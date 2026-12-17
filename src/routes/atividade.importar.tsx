// Importar atividade do relógio (COROS, Garmin, Polar, Suunto, Apple...):
// a pessoa exporta o treino como .FIT/.GPX/.TCX no app do relógio e escolhe o
// arquivo aqui. Mostra a prévia (mapa + números), deixa ajustar modalidade e
// descrição e salva com o horário real do treino.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, FileUp, Watch } from "lucide-react";
import { StatusBar } from "@/components/StatusBar";
import { Textarea } from "@/components/ui/textarea";
import { importActivityFromFile, uploadActivityMapSnapshot } from "@/lib/api";
import { generateActivityMapSnapshot } from "@/lib/activity-map-snapshot";
import { parseActivityFile, type ImportedActivity } from "@/lib/activity-file-import";
import { decideMotorized } from "@/lib/motorized";

export const Route = createFileRoute("/atividade/importar")({
  component: ImportActivityScreen,
  head: () => ({ meta: [{ title: "Importar do relógio — OutVitar" }] }),
});

const MODALIDADES = [
  { value: "corrida", label: "🏃 Corrida" },
  { value: "pedalada", label: "🚴 Pedal" },
  { value: "caminhada", label: "🚶 Caminhada" },
  { value: "trilha", label: "🥾 Trilha" },
  { value: "natacao", label: "🏊 Natação" },
  { value: "outro", label: "✨ Outro" },
];

const MAX_POINTS = 5000;

/** Mantém no máximo MAX_POINTS pontos (sempre com o 1º e o último). */
function thin<T>(pts: T[]): T[] {
  if (pts.length <= MAX_POINTS) return pts;
  const step = pts.length / MAX_POINTS;
  const out: T[] = [];
  for (let i = 0; i < MAX_POINTS - 1; i++) out.push(pts[Math.floor(i * step)]);
  out.push(pts[pts.length - 1]);
  return out;
}

function fmtDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function ImportActivityScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [activity, setActivity] = useState<ImportedActivity | null>(null);
  const [fileName, setFileName] = useState("");
  const [modalidade, setModalidade] = useState("outro");
  const [description, setDescription] = useState("");
  const [snapshot, setSnapshot] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [motor_, setMotor_] = useState(false);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const onFile = async (file: File) => {
    setReading(true);
    try {
      const parsed = parseActivityFile(file.name, await file.arrayBuffer());
      const points = thin(parsed.points);
      const a: ImportedActivity = {
        ...parsed,
        points,
        route: { type: "LineString", coordinates: points.map((p) => [p.lng, p.lat]) },
      };
      setActivity(a);
      setFileName(file.name);
      setModalidade(a.activityType);
      setDescription(a.name ?? "");
      try {
        const blob = await generateActivityMapSnapshot(points);
        setSnapshot(blob);
        setPreviewUrl(blob ? URL.createObjectURL(blob) : null);
      } catch {
        setSnapshot(null);
        setPreviewUrl(null);
      }
    } catch (e) {
      setActivity(null);
      toast.error(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally {
      setReading(false);
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!activity) throw new Error("Escolha um arquivo primeiro.");
      let mapSnapshotUrl: string | null = null;
      if (snapshot) {
        try {
          mapSnapshotUrl = await uploadActivityMapSnapshot(snapshot);
        } catch {
          mapSnapshotUrl = null;
        }
      }
      const motor = decideMotorized({
        userSaidMotor: motor_,
        activityType: modalidade,
        distanceMeters: activity.distanceMeters,
        movingSeconds: activity.movingSeconds,
      });
      return importActivityFromFile({
        motorized: motor.motorized,
        motorizedSource: motor.source,
        activityType: modalidade,
        description: description.trim() || null,
        points: activity.points,
        route: activity.route,
        startTime: activity.startTime,
        endTime: activity.endTime,
        distanceMeters: activity.distanceMeters,
        movingSeconds: activity.movingSeconds,
        elapsedSeconds: activity.elapsedSeconds,
        elevationGain: activity.elevationGain,
        mapSnapshotUrl,
      });
    },
    onSuccess: (saved) => {
      toast.success("Atividade importada! 🎉");
      void qc.invalidateQueries({ queryKey: ["community-posts"] });
      void qc.invalidateQueries({ queryKey: ["my-activities"] });
      navigate({ to: "/atividade/$activityId", params: { activityId: saved.id } });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar a atividade."),
  });

  const km = activity ? activity.distanceMeters / 1000 : 0;
  const speed = activity && activity.movingSeconds > 0 ? (activity.distanceMeters / activity.movingSeconds) * 3.6 : 0;

  return (
    <div className="pb-24">
      <StatusBar />
      <div className="flex items-center gap-3 px-5 pt-2">
        <Link to="/perfil" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card" aria-label="Voltar">
          <ChevronLeft size={18} />
        </Link>
        <span className="text-xs font-medium text-muted-foreground">Importar do relógio</span>
      </div>

      <div className="px-5 mt-4">
        <h1 className="font-display text-2xl font-semibold leading-tight">Trazer treino do relógio ⌚</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          COROS, Garmin, Polar, Suunto, Amazfit… Exporte a atividade como arquivo <b>.FIT</b>, <b>.GPX</b> ou <b>.TCX</b> e escolha aqui.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onFile(f);
          e.target.value = "";
        }}
      />

      {!activity ? (
        <>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={reading}
            className="mx-5 mt-5 flex w-[calc(100%-2.5rem)] flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 py-10 text-center active:scale-[0.99]"
          >
            <FileUp size={32} className="text-primary" />
            <span className="text-sm font-semibold">{reading ? "Lendo o arquivo..." : "Escolher arquivo do treino"}</span>
            <span className="text-xs text-muted-foreground">.FIT, .GPX ou .TCX</span>
          </button>

          <section className="mx-5 mt-6 rounded-2xl bg-card p-4 shadow-card">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Watch size={16} className="text-primary" /> Como exportar no app da COROS
            </div>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Abra o app COROS e toque na atividade.</li>
              <li>Toque nos três pontinhos (⋯) no canto de cima.</li>
              <li>Escolha <b>Exportar dados</b> → formato <b>.fit</b> (ou .gpx).</li>
              <li>Salve no celular (Arquivos/Downloads) ou compartilhe para si mesmo.</li>
              <li>Volte aqui, toque em Escolher arquivo e selecione o treino.</li>
            </ol>
            <p className="mt-2 text-xs text-muted-foreground">
              Garmin Connect: atividade → ⚙️ → Exportar original (.fit). Strava: atividade → ⋯ → Exportar GPX.
            </p>
            <Link
              to="/ajuda"
              search={{ artigo: "importar-relogio" }}
              className="mt-3 inline-block text-xs font-semibold text-primary"
            >
              Ver passo a passo completo →
            </Link>
          </section>
        </>
      ) : (
        <>
          <section className="mx-5 mt-5 overflow-hidden rounded-3xl bg-card shadow-card">
            {previewUrl ? (
              <img src={previewUrl} alt="Trajeto" className="aspect-[16/10] w-full object-cover" />
            ) : (
              <div className="grid aspect-[16/10] w-full place-items-center bg-muted text-sm text-muted-foreground">Trajeto pronto</div>
            )}
            <div className="p-4">
              <div className="text-xs text-muted-foreground">
                {new Date(activity.startTime).toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short" })}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Metric label="Distância" value={`${km.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km`} />
                <Metric label="Em movimento" value={fmtDuration(activity.movingSeconds)} />
                <Metric label="Velocidade média" value={`${speed.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km/h`} />
                <Metric label="Ganho de elevação" value={`${activity.elevationGain} m`} />
              </div>
              <div className="mt-2 text-[11px] text-muted-foreground">
                Tempo total {fmtDuration(activity.elapsedSeconds)} · {activity.points.length} pontos · {fileName}
              </div>
            </div>
          </section>

          <section className="px-5 mt-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Modalidade</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {MODALIDADES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setModalidade(m.value)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${modalidade === m.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Como foi a atividade?</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMotor_(false)}
                className={`rounded-2xl border p-3 text-left ${!motor_ ? "border-primary bg-primary/10" : "border-border bg-card"}`}
              >
                <span className="block text-sm font-semibold">💪 Esforço físico</span>
                <span className="block text-[11px] text-muted-foreground">Entra no ranking.</span>
              </button>
              <button
                type="button"
                onClick={() => setMotor_(true)}
                className={`rounded-2xl border p-3 text-left ${motor_ ? "border-[#f97316] bg-[#f97316]/10" : "border-border bg-card"}`}
              >
                <span className="block text-sm font-semibold">🏍️ Com motor</span>
                <span className="block text-[11px] text-muted-foreground">Fica fora do ranking.</span>
              </button>
            </div>
            <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Como foi? (opcional)</div>
            <Textarea
              className="mt-2"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Conte como foi o treino..."
            />
            <button
              type="button"
              onClick={() => save.mutate()}
              disabled={save.isPending}
              className="mt-5 w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card disabled:opacity-60"
            >
              {save.isPending ? "Salvando..." : "Salvar atividade"}
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-2 w-full py-2 text-center text-xs font-medium text-muted-foreground"
            >
              Escolher outro arquivo
            </button>
            <p className="mt-1 text-center text-[11px] text-muted-foreground">
              A atividade vai para o seu perfil e para a comunidade, com a data e o horário do treino.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="font-display text-xl font-semibold">{value}</div>
    </div>
  );
}
