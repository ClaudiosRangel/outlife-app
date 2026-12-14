import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import {
  fetchDestinationsRaw,
  fetchLiveActivityFriends,
  fetchMyProfile,
  resolveAsset,
} from "@/lib/api";
import type { SharedLocation, LiveActivityFriend } from "@/lib/api";
import { deriveIsLive } from "@/lib/live-activity";
import { Locate, User, Layers, MessageCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { getMapboxToken, MAP_LAYERS, type MapLayerKey } from "@/lib/map-config";
import { SosButton } from "@/components/SosButton";
import { formatLiveRecency } from "@/lib/live-activity";

const BRAZIL_CENTER: [number, number] = [-15.7801, -47.9292];
const BRAZIL_ZOOM = 4;

// Nível de zoom aproximado de rua usado ao centralizar num amigo selecionado
// na Live_Friends_List (Requirement 4.1).
const ZOOM_RUA = 16;

// A query ["shared-locations"] pode retornar tanto SharedLocation (estático)
// quanto o superset LiveActivityFriend (com activity_type + is_live) — o
// MapView deve funcionar com ambos (retrocompatibilidade). Este alias descreve
// esse tipo de linha "possivelmente ao vivo".
type MaybeLiveLocation = SharedLocation &
  Partial<Pick<LiveActivityFriend, "activity_type" | "is_live" | "is_online" | "sos_active" | "sos_since">>;

const defaultIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

// "Você está aqui": ponto azul com halo.
const meIcon = L.divIcon({
  className: "outlife-me-marker",
  html: '<div style="width:18px;height:18px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25)"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

// "Bora agora?": pino laranja com megafone e anel pulsante.
const callIcon = L.divIcon({
  className: "outlife-call-marker",
  html: '<div style="position:relative;width:44px;height:44px"><div style="position:absolute;inset:-8px;border-radius:9999px;border:3px solid #f97316;animation:ov-sos-ring 1.6s ease-out infinite"></div><div style="width:44px;height:44px;border-radius:9999px;background:#f97316;border:3px solid #fff;box-shadow:0 4px 12px rgba(249,115,22,.5);display:grid;place-items:center;font-size:22px">📣</div></div>',
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  popupAnchor: [0, -22],
});

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function avatarDivIcon(
  url: string | null,
  name: string,
  highlighted = false,
  opts: { sos?: boolean; label?: string } = {},
): L.DivIcon {
  const src = url ? resolveAsset(url) : "";
  const safeName = escapeHtml(name);
  const sos = !!opts.sos;
  const inner = src
    ? `<img src="${src}" alt="${safeName}" style="width:100%;height:100%;object-fit:cover;border-radius:9999px"/>`
    : `<div style="width:100%;height:100%;display:grid;place-items:center;background:${sos ? "#dc2626" : "#16a34a"};color:white;font-weight:600;border-radius:9999px;font-size:14px">${escapeHtml((name?.[0] ?? "?").toUpperCase())}</div>`;
  // Selecionado ou em SOS = maior. SOS: borda vermelha, anel pulsante e selo "SOS".
  const size = sos ? 52 : highlighted ? 48 : 40;
  const border = sos ? "3px solid #dc2626" : highlighted ? "3px solid #16a34a" : "3px solid white";
  const shadow = sos
    ? "0 0 0 4px rgba(220,38,38,.45),0 4px 14px rgba(220,38,38,.6)"
    : highlighted
      ? "0 0 0 3px rgba(22,163,74,.35),0 4px 12px rgba(0,0,0,.35)"
      : "0 2px 8px rgba(0,0,0,.25)";
  const anchor = size / 2;
  const labelBg = sos ? "#dc2626" : "rgba(255,255,255,.96)";
  const labelColor = sos ? "#fff" : "#111827";
  const label = `<div style="position:absolute;top:${size + 4}px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${labelBg};color:${labelColor};font-size:12px;font-weight:600;line-height:1.2;padding:2px 8px;border-radius:9999px;box-shadow:0 1px 4px rgba(0,0,0,.3);text-align:center">${safeName}${opts.label ? `<div style="font-size:11px;font-weight:700">${escapeHtml(opts.label)}</div>` : ""}</div>`;
  const ring = sos
    ? `<div style="position:absolute;inset:-10px;border-radius:9999px;border:3px solid #dc2626;animation:ov-sos-ring 1.4s ease-out infinite"></div>`
    : "";
  const badge = sos
    ? `<div style="position:absolute;top:-8px;right:-12px;background:#dc2626;color:#fff;font-size:10px;font-weight:800;padding:1px 5px;border-radius:9999px;border:2px solid #fff">SOS</div>`
    : "";
  return L.divIcon({
    className: sos
      ? "outlife-user-marker outlife-user-marker--sos"
      : highlighted
        ? "outlife-user-marker outlife-user-marker--selected"
        : "outlife-user-marker",
    html: `<div style="position:relative;width:${size}px;height:${size}px">${ring}<div style="width:${size}px;height:${size}px;border-radius:9999px;border:${border};box-shadow:${shadow};overflow:hidden;background:#fff${sos ? ";animation:ov-sos-pulse 1.2s ease-in-out infinite" : ""}">${inner}</div>${badge}${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [anchor, anchor],
    popupAnchor: [0, -anchor],
  });
}

// Determina, de forma robusta, se uma linha da query está "ao vivo".
// Prioriza o `is_live` calculado pelo servidor na VIEW public_user_locations_live
// quando disponível; caso contrário deriva pela função pura deriveIsLive
// combinando o activity_type (proxy de atividade in_progress) com a recência da
// posição. Linhas do tipo SharedLocation puro (sem esses campos) nunca são
// consideradas "ao vivo".
function isRowLive(row: MaybeLiveLocation, nowMs: number): boolean {
  if (typeof row.is_live === "boolean") return row.is_live;
  if (!("activity_type" in row)) return false;
  const updatedMs = Date.parse(row.location_updated_at);
  return deriveIsLive({
    hasInProgressActivity: row.activity_type != null,
    locationUpdatedAtMs: Number.isNaN(updatedMs) ? null : updatedMs,
    nowMs,
  });
}

export interface MapViewProps {
  /**
   * id do amigo selecionado na Live_Friends_List. Ao mudar, o mapa centraliza
   * na posição ao vivo do amigo e destaca o marcador (Requirements 4.1/4.2/4.3).
   * Opcional — sem esta prop o MapView funciona como antes (retrocompatível).
   */
  selectedFriendId?: string | null;
  /**
   * Chamado quando a posição ao vivo do amigo selecionado deixa de estar
   * disponível: o amigo sumiu da lista OU deixou de estar "ao vivo"
   * (Requirement 4.4). Opcional.
   */
  onSelectedFriendUnavailable?: (friendId: string) => void;
  /**
   * Marcadores extras da camada "agora" do Explorar (ex.: parceiros próximos).
   * Opcional — sem eles o MapView funciona como antes.
   */
  extraMarkers?: ExtraMarker[];
  /** Clique num marcador extra. */
  onExtraMarkerClick?: (m: ExtraMarker) => void;
  /**
   * Ponto para centralizar o mapa automaticamente (posição do usuário ou
   * região buscada). O mapa centraliza na 1ª vez e quando o ponto muda de
   * lugar de verdade (> 2 km), sem "puxar" o mapa a cada atualização de GPS.
   */
  focus?: { lat: number; lng: number } | null;
}

export type ExtraMarker = {
  id: string;
  kind: "friend" | "partner" | "event" | "call";
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  avatarUrl?: string | null;
  href?: string;
};

export default function MapView({
  selectedFriendId,
  onSelectedFriendUnavailable,
  extraMarkers = [],
  onExtraMarkerClick,
  focus = null,
}: MapViewProps = {}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const mapRef = useRef<L.Map | null>(null);
  // Camada de mapa selecionada (outdoors/satélite/ruas) — item 2 do redesign.
  const [layer, setLayer] = useState<MapLayerKey>("outdoors");

  const { data: destinations = [] } = useQuery({
    queryKey: ["destinations-raw"],
    queryFn: fetchDestinationsRaw,
  });

  // Fonte única de verdade para ["shared-locations"] (Req 6.3): a queryFn é
  // `fetchLiveActivityFriends` (VIEW superset public_user_locations_live), para
  // que o MapView e a LiveFriendsList compartilhem a MESMA key sem duas queryFn
  // divergentes. O MapView consome o superset via MaybeLiveLocation (is_live /
  // activity_type), preservando o comportamento estático quando esses campos
  // não vierem.
  const { data: shared = [], isFetched: sharedFetched } = useQuery<MaybeLiveLocation[]>({
    queryKey: ["shared-locations"],
    queryFn: fetchLiveActivityFriends,
    // Tempo real (~15s): acompanha o publisher do celular em atividade sem
    // exigir toque em "Atualizar agora".
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    enabled: !!user,
  });

  const { data: myProfile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user,
  });

  const myLat = myProfile?.latitude != null ? Number(myProfile.latitude) : null;
  const myLng = myProfile?.longitude != null ? Number(myProfile.longitude) : null;
  const sharingActive =
    myProfile?.location_sharing_mode &&
    myProfile.location_sharing_mode !== "none" &&
    myLat != null &&
    myLng != null;

  // Ao selecionar um amigo (mudança de selectedFriendId), centraliza o mapa na
  // posição ao vivo dele com zoom de rua (Req 4.1). O destaque do marcador é
  // aplicado na renderização (avatarDivIcon com highlighted), mais abaixo.
  // (A centralização no amigo selecionado fica mais abaixo, depois de o mapa
  // estar pronto — vindo de outra tela, a posição dele pode chegar depois.)

  // A cada atualização da query ["shared-locations"] (refetch periódico ou
  // invalidação), reavalia o amigo selecionado: se ele sumiu da lista ou
  // deixou de estar "ao vivo", avisa o consumidor para indicar indisponibilidade
  // (Req 4.4). Enquanto continua ao vivo, o Marker apenas re-renderiza na nova
  // posição (Req 4.3), sem ação aqui.
  useEffect(() => {
    if (!selectedFriendId || !onSelectedFriendUnavailable) return;
    // Antes da 1ª resposta a lista ainda está vazia: não é "indisponível".
    if (!sharedFetched) return;
    const nowMs = Date.now();
    const friend = shared.find((u) => u.id === selectedFriendId);
    // Mesmo critério de quem aparece no mapa (em atividade, online ou SOS).
    const visible =
      !!friend && (friend.sos_active === true || friend.is_online !== false || isRowLive(friend, nowMs));
    if (!visible) {
      onSelectedFriendUnavailable(selectedFriendId);
    }
  }, [shared, sharedFetched, selectedFriendId, onSelectedFriendUnavailable]);

  // Centraliza sozinho em quem está usando o app (sem apertar "Centralizar em mim").
  const lastFocusRef = useRef<{ lat: number; lng: number } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  useEffect(() => {
    if (!focus || !mapReady || !mapRef.current) return;
    // Com um amigo selecionado, o mapa fica nele (não volta para mim).
    if (selectedFriendId) return;
    const prev = lastFocusRef.current;
    const moved =
      !prev ||
      Math.abs(prev.lat - focus.lat) > 0.02 ||
      Math.abs(prev.lng - focus.lng) > 0.02;
    if (!moved) return;
    lastFocusRef.current = focus;
    mapRef.current.setView([focus.lat, focus.lng], prev ? mapRef.current.getZoom() : 13, { animate: true });
  }, [focus?.lat, focus?.lng, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ao selecionar um amigo, centraliza o mapa na posição ao vivo dele com zoom
  // de rua (Req 4.1), UMA vez por seleção, assim que o mapa estiver pronto e a
  // posição dele tiver chegado (vindo de outra tela, chega depois). As
  // atualizações seguintes só movem o marcador (Req 4.3), sem puxar o mapa.
  const selectedFriend = selectedFriendId ? shared.find((u) => u.id === selectedFriendId) : undefined;
  const centeredForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedFriendId) {
      centeredForRef.current = null;
      return;
    }
    if (!selectedFriend || !mapReady || !mapRef.current) return;
    if (centeredForRef.current === selectedFriendId) return;
    centeredForRef.current = selectedFriendId;
    mapRef.current.setView([selectedFriend.latitude, selectedFriend.longitude], ZOOM_RUA, { animate: true });
  }, [selectedFriendId, selectedFriend?.latitude, selectedFriend?.longitude, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const centerOnMe = () => {
    if (focus) {
      mapRef.current?.setView([focus.lat, focus.lng], 14, { animate: true });
      return;
    }
    if (sharingActive && myLat != null && myLng != null) {
      mapRef.current?.setView([myLat, myLng], 13, { animate: true });
    } else {
      mapRef.current?.setView(BRAZIL_CENTER, BRAZIL_ZOOM, { animate: true });
    }
  };

  // Mostra só quem está com o app ligado agora (posição < 3 min), em atividade ou em SOS.
  const nowMs = Date.now();
  const shownUsers = shared
    .filter((u) => u.sos_active === true || u.is_online !== false || isRowLive(u, nowMs))
    .sort((x, y) => Number(x.sos_active === true) - Number(y.sos_active === true));

  const markers = destinations.filter((d) => d.latitude != null && d.longitude != null);

  return (
    <>
      {/* `isolate` contém os z-index internos do Leaflet (controles de zoom
          chegam a 1000) dentro deste elemento, evitando que "escapem" e
          apareçam por cima de outros conteúdos da página (mesmo bug
          corrigido em ActivityMap.tsx). */}
      <div className="relative isolate mx-5 mb-2 h-[30rem] overflow-hidden rounded-3xl shadow-card bg-gradient-sky">
        <div className="absolute left-2 top-2 z-[1000]">
          <SosButton />
        </div>
        {/* Seletor de camada (outdoors/satélite/ruas) — só com tiles Mapbox. */}
        {getMapboxToken() && (
          <div className="absolute right-2 top-2 z-[1000] flex gap-1 rounded-full bg-white/90 p-1 shadow-md backdrop-blur">
            {MAP_LAYERS.map((l) => (
              <button
                key={l.key}
                onClick={() => setLayer(l.key)}
                aria-label={t(`explore.mapLayers.${l.key}`, l.key)}
                className={`grid h-7 w-7 place-items-center rounded-full text-[10px] font-semibold transition-base ${
                  layer === l.key ? "bg-primary text-primary-foreground" : "text-gray-700"
                }`}
              >
                {l.key === "outdoors" ? <Layers size={13} /> : l.key === "satellite" ? "🛰" : "🗺"}
              </button>
            ))}
          </div>
        )}
        <MapContainer
          center={BRAZIL_CENTER}
          zoom={BRAZIL_ZOOM}
          scrollWheelZoom={false}
          style={{ height: "100%", width: "100%" }}
          ref={(m) => {
            mapRef.current = m;
            if (m && !mapReady) setMapReady(true);
          }}
        >
          {(() => {
            // Tiles do Mapbox (estilo outdoors moderno) quando há token — dá o
            // visual Mapbox mantendo o Leaflet, que é confiável no WebView
            // Android (mapbox-gl/WebGL falha "context lost" no WebView). Sem
            // token, cai nos tiles gratuitos do OpenStreetMap.
            const token = getMapboxToken();
            if (token) {
              const style = MAP_LAYERS.find((l) => l.key === layer)?.style ?? "outdoors-v12";
              return (
                <TileLayer
                  key={style}
                  attribution='&copy; <a href="https://www.mapbox.com/">Mapbox</a> &copy; OpenStreetMap'
                  tileSize={512}
                  zoomOffset={-1}
                  url={`https://api.mapbox.com/styles/v1/mapbox/${style}/tiles/{z}/{x}/{y}?access_token=${token}`}
                />
              );
            }
            return (
              <TileLayer
                attribution="&copy; OpenStreetMap"
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            );
          })()}
          {focus && (
            <Marker position={[focus.lat, focus.lng]} icon={meIcon} zIndexOffset={1500} interactive={false} />
          )}
          {markers.map((d) => (
            <Marker
              key={d.id}
              position={[Number(d.latitude), Number(d.longitude)]}
              icon={defaultIcon}
            >
              <Popup>
                <div className="text-xs">
                  <div className="font-semibold">{d.name}</div>
                  <div className="text-muted-foreground">{d.region ?? d.state ?? ""}</div>
                  <Link to="/explorar" className="mt-1 inline-block font-semibold text-primary">
                    Ver detalhes →
                  </Link>
                </div>
              </Popup>
            </Marker>
          ))}
          {shownUsers.map((u) => {
            const isSelected = selectedFriendId != null && u.id === selectedFriendId;
            const name = u.full_name ?? u.username ?? "Aventureiro";
            const sos = u.sos_active === true;
            const live = isRowLive(u, nowMs);
            const typeLabel = u.activity_type
              ? t(`liveFriends.activityType.${u.activity_type}`, {
                  defaultValue: u.activity_type.charAt(0).toUpperCase() + u.activity_type.slice(1),
                })
              : null;
            const recency = formatLiveRecency({
              locationUpdatedAtMs: Date.parse(u.location_updated_at),
              nowMs,
            });
            const status = sos
              ? "PEDIU SOCORRO"
              : live && typeLabel
                ? `Fazendo agora: ${typeLabel}`
                : u.is_online === false
                  ? `Não está em atividade · visto ${recency.label}`
                  : "Não está em atividade no momento";
            return (
              <Marker
                key={u.id}
                position={[u.latitude, u.longitude]}
                icon={avatarDivIcon(u.avatar_url, name, isSelected, { sos, label: sos ? status : undefined })}
                zIndexOffset={sos ? 2000 : isSelected ? 1000 : 0}
              >
                <Popup minWidth={220}>
                  <div className="text-sm">
                    <div className="text-base font-semibold">{name}</div>
                    {u.username && <div className="text-xs text-muted-foreground">@{u.username}</div>}
                    <div
                      className={`mt-1 font-semibold ${sos ? "text-red-600" : live ? "text-green-600" : "text-muted-foreground"}`}
                    >
                      {status}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Link
                        to="/chat/$userId"
                        params={{ userId: u.id }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold !text-primary-foreground"
                      >
                        <MessageCircle size={13} /> Conversar
                      </Link>
                      <Link
                        to="/u/$userId"
                        params={{ userId: u.id }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary"
                      >
                        <User size={13} /> Ver perfil
                      </Link>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
          {/* Marcadores extras da camada "agora" (ex.: parceiros próximos).
              Amigos já vêm de `shared`; aqui plotamos os de tipo != friend
              para não duplicar. */}
          {extraMarkers
            .filter((m) => m.kind !== "friend" && Number.isFinite(m.lat) && Number.isFinite(m.lng))
            .map((m) => (
              <Marker key={m.id} position={[m.lat, m.lng]} icon={m.kind === "call" ? callIcon : defaultIcon}>
                <Popup>
                  <div className="text-xs">
                    <div className="font-semibold">{m.title}</div>
                    {m.subtitle && <div className="text-muted-foreground">{m.subtitle}</div>}
                    <button
                      onClick={() => onExtraMarkerClick?.(m)}
                      className="mt-1 inline-block font-semibold text-primary"
                    >
                      Ver →
                    </button>
                  </div>
                </Popup>
              </Marker>
            ))}
        </MapContainer>
      </div>
      <div className="mx-5 mb-5 flex justify-end">
        <button
          onClick={centerOnMe}
          className="inline-flex items-center gap-1.5 rounded-full bg-card border border-border px-3 py-1.5 text-[11px] font-medium shadow-card"
        >
          <Locate size={12} /> {focus || sharingActive ? t("location.centerMe") : t("location.centerBrazil")}
        </button>
      </div>
    </>
  );
}
