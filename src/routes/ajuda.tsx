// Central de Ajuda ("Me ajude"), no padrão dos melhores apps: busca no topo,
// perguntas mais buscadas, categorias, artigos passo a passo com atalho para
// a tela e "Não achou? Fale com a gente" no fim.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Mail, MessageSquarePlus, Search, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { StatusBar } from "@/components/StatusBar";
import { AppFeedbackSheet } from "@/components/AppFeedback";
import { HELP_ARTICLES, HELP_CATEGORIES, searchHelp, type HelpArticle } from "@/lib/help-content";

const SUPPORT_EMAIL = "avidanaoesotrilhar@gmail.com";

export const Route = createFileRoute("/ajuda")({
  component: HelpCenter,
  validateSearch: (s: Record<string, unknown>): { artigo?: string } =>
    typeof s.artigo === "string" ? { artigo: s.artigo } : {},
  head: () => ({
    meta: [
      { title: "Me ajude — OutVitar" },
      { name: "description", content: "Central de ajuda do OutVitar: passo a passo de todos os recursos." },
    ],
  }),
});

function HelpCenter() {
  const navigate = useNavigate();
  const { artigo } = Route.useSearch();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const opened = artigo ? HELP_ARTICLES.find((a) => a.id === artigo) ?? null : null;
  const results = useMemo(() => searchHelp(query), [query]);
  const popular = HELP_ARTICLES.filter((a) => a.popular);
  const inCategory = category ? HELP_ARTICLES.filter((a) => a.category === category) : [];

  const openArticle = (a: HelpArticle) => navigate({ to: "/ajuda", search: { artigo: a.id } });

  if (opened) {
    return <ArticleView article={opened} onBack={() => navigate({ to: "/ajuda", search: {} })} onOpen={openArticle} />;
  }

  return (
    <div className="pb-24">
      <div className="bg-gradient-forest px-5 pb-6 text-white">
        <StatusBar light />
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? window.history.back() : navigate({ to: "/" }))}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/15 backdrop-blur-md"
            aria-label="Voltar"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-xs font-medium uppercase tracking-widest text-white/70">Central de ajuda</span>
          <span className="w-9" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold">Oi! Como podemos te ajudar? 👋</h1>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-foreground shadow-card">
          <Search size={18} className="shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busque: gravar, SOS, notificação, amigos..."
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Limpar">
              <X size={16} className="text-muted-foreground" />
            </button>
          )}
        </div>
      </div>

      {query.trim() ? (
        <section className="px-5 mt-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {results.length > 0 ? `${results.length} resultado${results.length === 1 ? "" : "s"}` : "Nada encontrado"}
          </h2>
          {results.length > 0 ? (
            <ArticleList articles={results} onOpen={openArticle} />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Tente outras palavras (ex.: "foto", "senha", "mapa") ou fale com a gente aqui embaixo.
            </p>
          )}
        </section>
      ) : category ? (
        <section className="px-5 mt-5">
          <button type="button" onClick={() => setCategory(null)} className="flex items-center gap-1 text-xs font-semibold text-primary">
            <ChevronLeft size={14} /> Todas as categorias
          </button>
          <h2 className="mt-2 font-display text-lg font-semibold">
            {HELP_CATEGORIES.find((c) => c.id === category)?.emoji} {HELP_CATEGORIES.find((c) => c.id === category)?.label}
          </h2>
          <ArticleList articles={inCategory} onOpen={openArticle} />
        </section>
      ) : (
        <>
          <section className="px-5 mt-5">
            <h2 className="font-display text-base font-semibold">Mais buscadas</h2>
            <ArticleList articles={popular} onOpen={openArticle} />
          </section>
          <section className="px-5 mt-6">
            <h2 className="font-display text-base font-semibold">Categorias</h2>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {HELP_CATEGORIES.map((c) => {
                const count = HELP_ARTICLES.filter((a) => a.category === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className="flex items-center gap-2 rounded-2xl bg-card p-3 text-left shadow-card active:scale-[0.98]"
                  >
                    <span className="text-2xl leading-none">{c.emoji}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-tight">{c.label}</span>
                      <span className="text-[11px] text-muted-foreground">{count} artigo{count === 1 ? "" : "s"}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      <ContactBlock onFeedback={() => setFeedbackOpen(true)} />
      <AppFeedbackSheet open={feedbackOpen} onOpenChange={setFeedbackOpen} source="manual" />
    </div>
  );
}

function ArticleList({ articles, onOpen }: { articles: HelpArticle[]; onOpen: (a: HelpArticle) => void }) {
  return (
    <div className="mt-2 overflow-hidden rounded-2xl bg-card shadow-card">
      {articles.map((a, i) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onOpen(a)}
          className={`flex w-full items-center gap-3 p-3 text-left active:bg-muted ${i > 0 ? "border-t border-border" : ""}`}
        >
          <span className="text-lg leading-none">{HELP_CATEGORIES.find((c) => c.id === a.category)?.emoji}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold leading-tight">{a.title}</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{a.summary}</span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

function ArticleView({
  article,
  onBack,
  onOpen,
}: {
  article: HelpArticle;
  onBack: () => void;
  onOpen: (a: HelpArticle) => void;
}) {
  const [voted, setVoted] = useState<"up" | "down" | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const cat = HELP_CATEGORIES.find((c) => c.id === article.category);
  const related = HELP_ARTICLES.filter((a) => a.category === article.category && a.id !== article.id).slice(0, 4);
  return (
    <div className="pb-24">
      <StatusBar />
      <div className="flex items-center gap-3 px-5 pt-2">
        <button
          type="button"
          onClick={onBack}
          className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card"
          aria-label="Voltar"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="text-xs font-medium text-muted-foreground">
          {cat?.emoji} {cat?.label}
        </span>
      </div>

      <div className="px-5 mt-4">
        <h1 className="font-display text-2xl font-semibold leading-tight">{article.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{article.summary}</p>
      </div>

      <ol className="px-5 mt-5 space-y-3">
        {article.steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {i + 1}
            </span>
            <span className="pt-0.5 text-sm leading-relaxed">{s}</span>
          </li>
        ))}
      </ol>

      {article.tips && article.tips.length > 0 && (
        <div className="mx-5 mt-5 rounded-2xl bg-[var(--sun)]/10 p-3">
          <div className="text-xs font-semibold">💡 Dica</div>
          {article.tips.map((tip) => (
            <p key={tip} className="mt-1 text-sm leading-relaxed text-foreground/90">
              {tip}
            </p>
          ))}
        </div>
      )}

      {article.link && (
        <div className="px-5 mt-5">
          <Link
            to={article.link.to as never}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card"
          >
            {article.link.label} <ChevronRight size={16} />
          </Link>
        </div>
      )}

      <div className="mx-5 mt-6 rounded-2xl bg-card p-4 text-center shadow-card">
        {voted ? (
          <div className="text-sm">
            {voted === "up" ? "Que bom que ajudou! 💚" : "Poxa! Conta pra gente o que faltou:"}
            {voted === "down" && (
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="mt-2 block w-full rounded-xl border border-border py-2 text-xs font-semibold"
              >
                Enviar sugestão
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="text-sm font-semibold">Isso te ajudou?</div>
            <div className="mt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setVoted("up")}
                className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-semibold"
              >
                <ThumbsUp size={14} /> Sim
              </button>
              <button
                type="button"
                onClick={() => setVoted("down")}
                className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-semibold"
              >
                <ThumbsDown size={14} /> Não
              </button>
            </div>
          </>
        )}
      </div>

      {related.length > 0 && (
        <section className="px-5 mt-6">
          <h2 className="font-display text-base font-semibold">Veja também</h2>
          <ArticleList articles={related} onOpen={onOpen} />
        </section>
      )}

      <ContactBlock onFeedback={() => setFeedbackOpen(true)} />
      <AppFeedbackSheet open={feedbackOpen} onOpenChange={setFeedbackOpen} source="manual" />
    </div>
  );
}

function ContactBlock({ onFeedback }: { onFeedback: () => void }) {
  return (
    <section className="mx-5 mt-8 rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="font-display text-base font-semibold">Não achou o que precisava?</div>
      <p className="mt-1 text-xs text-muted-foreground">A equipe do OutVitar responde rapidinho.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Ajuda no app OutVitar")}`}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-primary py-3 text-xs font-semibold text-primary-foreground"
        >
          <Mail size={14} /> Falar com o suporte
        </a>
        <button
          type="button"
          onClick={onFeedback}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-border py-3 text-xs font-semibold"
        >
          <MessageSquarePlus size={14} /> Dar sugestão
        </button>
      </div>
    </section>
  );
}
