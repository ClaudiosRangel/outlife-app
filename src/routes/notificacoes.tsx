import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { boraModalidade } from "@/lib/bora-agora";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FollowBackDialog, type FollowBackTarget } from "@/components/FollowBackDialog";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Bell, Check, MessageCircle, Siren, Store, UserCheck, X } from "lucide-react";
import { StatusBar } from "@/components/StatusBar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import {
  acceptFriendRequest,
  fetchFriends,
  removeFriend,
  fetchNotifications,
  markNotificationsAsRead,
  resolveAsset,
  type Notification,
} from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { playNotificationSound } from "@/lib/notification-sound";
import avatarFallback from "@/assets/avatar-default.svg";

export const Route = createFileRoute("/notificacoes")({
  component: NotificationsScreen,
  head: () => ({
    meta: [
      { title: "Notificações — OutVitar" },
      { name: "description", content: "Acompanhe solicitações de amizade e outros eventos importantes." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/notificacoes" }],
  }),
});

// NOTA (Requirement 9.8 / task 18.2): a queryKey ["notifications", "unread-count"]
// é o nome combinado para a query de `fetchUnreadNotificationCount` usada pelo
// indicador do sino em `/`. Esta tela invalida essa mesma queryKey ao marcar
// notificações como lidas, para que o indicador desapareça imediatamente sem
// esperar um novo carregamento da página inicial.

type NotifierProfile = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

function NotificationsScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [authLoading, user, navigate]);

  // Requirement 9.3 — `fetchNotifications` já retorna em ordem cronológica
  // decrescente (ORDER BY created_at DESC no Production_Supabase_Project),
  // então a lista é exibida na ordem recebida, sem reordenação no client.
  //
  // `refetchInterval` faz a lista se atualizar sozinha a cada 30s enquanto
  // a tela estiver aberta (Requirement solicitado pelo usuário: alerta
  // sonoro + animação para notificações novas).
  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: fetchNotifications,
    enabled: !!user,
    refetchInterval: 30_000,
  });

  // Detecta ids de notificação vistos pela primeira vez nesta sessão (após
  // o carregamento inicial) para tocar o alerta sonoro e destacar o item
  // com uma animação de entrada, sem repetir a cada refetch subsequente.
  const seenIdsRef = useRef<Set<string> | null>(null);
  const [newlyArrivedIds, setNewlyArrivedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (notifications.length === 0) return;
    const currentIds = new Set(notifications.map((n) => n.id));
    if (seenIdsRef.current === null) {
      // Primeira carga: apenas registra os ids já existentes, sem alertar.
      seenIdsRef.current = currentIds;
      return;
    }
    const newIds = notifications.filter((n) => !seenIdsRef.current!.has(n.id)).map((n) => n.id);
    if (newIds.length > 0) {
      playNotificationSound();
      setNewlyArrivedIds(new Set(newIds));
      setTimeout(() => setNewlyArrivedIds(new Set()), 1000);
    }
    seenIdsRef.current = currentIds;
  }, [notifications]);

  // Ids de outros perfis referenciados no payload das notificações, para
  // exibir nome/avatar: `requesterId` (friend_request), `likerId` (post_like)
  // e `authorId` (activity_completed).
  const relatedProfileIds = useMemo(() => {
    const ids = notifications
      .map((n) => {
        if (n.type === "friend_request") return (n.payload as { requesterId?: string }).requesterId;
        if (n.type === "post_like") return (n.payload as { likerId?: string }).likerId;
        if (n.type === "friend_accepted") return (n.payload as { accepterId?: string }).accepterId;
        if (n.type === "post_reaction") return (n.payload as { reactorId?: string }).reactorId;
        if (n.type === "activity_completed") return (n.payload as { authorId?: string }).authorId;
        return undefined;
      })
      .filter((id): id is string => !!id);
    return Array.from(new Set(ids));
  }, [notifications]);

  const { data: profilesById = {} } = useQuery({
    queryKey: ["notifications-profiles", relatedProfileIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url")
        .in("id", relatedProfileIds);
      if (error) throw error;
      const map: Record<string, NotifierProfile> = {};
      for (const p of (data ?? []) as NotifierProfile[]) map[p.id] = p;
      return map;
    },
    enabled: relatedProfileIds.length > 0,
  });

  // Requirement 9.7 — marca como lidas exatamente as notificações não lidas
  // exibidas nesta sessão de visualização, uma única vez por montagem da
  // tela (o `markedRef` evita repetir a chamada quando o refetch disparado
  // pela própria marcação atualiza a lista).
  const markedRef = useRef(false);
  useEffect(() => {
    if (markedRef.current || notifications.length === 0) return;
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    markedRef.current = true;
    if (unreadIds.length === 0) return;
    markNotificationsAsRead(unreadIds)
      .then(() => {
        qc.invalidateQueries({ queryKey: ["notifications", user?.id] });
        // Requirement 9.8 — indicador do sino em `/` (task 18.2) reaproveita esta queryKey.
        qc.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
      })
      .catch(() => {
        // Falha silenciosa: não impede a visualização das notificações já carregadas.
      });
  }, [notifications, qc, user?.id]);

  // Estado real dos pedidos (para mostrar Aceitar/Recusar só enquanto pendente).
  const { data: friendRows = [] } = useQuery({
    queryKey: ["friends", user?.id],
    queryFn: fetchFriends,
    enabled: !!user,
  });
  const [followBack, setFollowBack] = useState<FollowBackTarget>(null);
  const acceptMut = useMutation({
    mutationFn: (v: { friendshipId: string; otherId: string; name: string }) => acceptFriendRequest(v.friendshipId),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ["friends", user?.id] });
      void qc.invalidateQueries({ queryKey: ["friend-suggestions-home"] });
      setFollowBack({ id: v.otherId, name: v.name });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível aceitar."),
  });
  const declineMut = useMutation({
    mutationFn: (friendshipId: string) => removeFriend(friendshipId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["friends", user?.id] });
      toast.success(t("notifications.declined", "Recusado"));
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível recusar."),
  });

  function renderNotification(n: Notification) {
    const isNew = newlyArrivedIds.has(n.id);
    const cardClassName = `flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card ${isNew ? "animate-pop-in ring-2 ring-primary/40" : ""}`;

    if (n.type === "friend_request") {
      const { requesterId, friendshipId } = n.payload as { requesterId?: string; friendshipId?: string };
      const requester = requesterId ? profilesById[requesterId] : undefined;
      const row = friendRows.find((r) => r.id === friendshipId);
      const state = !row ? "gone" : row.status === "accepted" ? "accepted" : row.status === "pending" ? "pending" : "gone";
      const name = requester?.full_name || t("profile.title");
      return (
        <div key={n.id} className={`${cardClassName} flex-wrap`}>
          <img
            src={resolveAsset(requester?.avatar_url, avatarFallback)}
            alt={requester?.full_name || ""}
            className="h-10 w-10 rounded-full object-cover"
            width={80}
            height={80}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{requester?.full_name || t("profile.title")}</span>{" "}
              {t("notifications.friendRequestText")}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
          {state === "pending" && friendshipId && requesterId ? (
            <div className="flex w-full gap-2 pl-[52px]">
              <button
                type="button"
                disabled={acceptMut.isPending}
                onClick={() => acceptMut.mutate({ friendshipId, otherId: requesterId, name })}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                <UserCheck size={14} /> {t("notifications.accept", "Aceitar")}
              </button>
              <button
                type="button"
                disabled={declineMut.isPending}
                onClick={() => declineMut.mutate(friendshipId)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-border py-2 text-sm font-semibold disabled:opacity-60"
              >
                <X size={14} /> {t("notifications.decline", "Recusar")}
              </button>
            </div>
          ) : state === "accepted" ? (
            <div className="flex w-full items-center gap-1 pl-[52px] text-xs font-semibold text-primary">
              <Check size={13} /> {t("notifications.accepted", "Aceito")}
            </div>
          ) : null}
        </div>
      );
    }

    if (n.type === "post_reaction") {
      const { reactorId, emoji } = n.payload as { reactorId?: string; emoji?: string };
      const reactor = reactorId ? profilesById[reactorId] : undefined;
      const icon = emoji === "fire" ? "🔥" : emoji === "strong" ? "💪" : emoji === "clap" ? "👏" : emoji === "mountain" ? "⛰️" : "👍";
      return (
        <Link key={n.id} to="/comunidade" className={cardClassName}>
          <span className="relative">
            <img
              src={resolveAsset(reactor?.avatar_url, avatarFallback)}
              alt={reactor?.full_name || ""}
              className="h-10 w-10 rounded-full object-cover"
              width={80}
              height={80}
            />
            <span className="absolute -bottom-1 -right-1 text-base leading-none">{icon}</span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{reactor?.full_name || t("profile.title")}</span>{" "}
              {t("notifications.postReactionText", "reagiu à sua publicação")} {icon}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </Link>
      );
    }

    if (n.type === "friend_accepted") {
      const accepterId = (n.payload as { accepterId?: string }).accepterId;
      const accepter = accepterId ? profilesById[accepterId] : undefined;
      const inner = (
        <>
          <img
            src={resolveAsset(accepter?.avatar_url, avatarFallback)}
            alt={accepter?.full_name || ""}
            className="h-10 w-10 rounded-full object-cover"
            width={80}
            height={80}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{accepter?.full_name || t("profile.title")}</span>{" "}
              {t("notifications.friendAcceptedText", "aceitou seu pedido. Agora vocês são amigos.")}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </>
      );
      return accepterId ? (
        <Link key={n.id} to="/u/$userId" params={{ userId: accepterId }} className={cardClassName}>
          {inner}
        </Link>
      ) : (
        <div key={n.id} className={cardClassName}>{inner}</div>
      );
    }

    if (n.type === "post_like") {
      const likerId = (n.payload as { likerId?: string }).likerId;
      const liker = likerId ? profilesById[likerId] : undefined;
      return (
        <div key={n.id} className={cardClassName}>
          <img
            src={resolveAsset(liker?.avatar_url, avatarFallback)}
            alt={liker?.full_name || ""}
            className="h-10 w-10 rounded-full object-cover"
            width={80}
            height={80}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{liker?.full_name || t("profile.title")}</span>{" "}
              {t("notifications.postLikeText")}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </div>
      );
    }

    if (n.type === "activity_completed") {
      const payload = n.payload as { authorId?: string; activityId?: string };
      const author = payload.authorId ? profilesById[payload.authorId] : undefined;
      // Requirement 5.4 — ao tocar, leva aos detalhes da atividade concluída.
      const card = (
        <>
          <img
            src={resolveAsset(author?.avatar_url, avatarFallback)}
            alt={author?.full_name || ""}
            className="h-10 w-10 rounded-full object-cover"
            width={80}
            height={80}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{author?.full_name || t("profile.title")}</span>{" "}
              {t("notifications.activityCompletedText")}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </>
      );

      if (payload.activityId) {
        return (
          <Link
            key={n.id}
            to="/atividade/$activityId"
            params={{ activityId: payload.activityId }}
            className={cardClassName}
          >
            {card}
          </Link>
        );
      }

      return (
        <div key={n.id} className={cardClassName}>
          {card}
        </div>
      );
    }

    if (n.type === "destination_approved") {
      const destName = (n.payload as { destinationName?: string }).destinationName ?? "Destino";
      return (
        <div key={n.id} className={cardClassName}>
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-green-100 text-green-600">
            ✓
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              Seu destino <span className="font-semibold">{destName}</span> foi aprovado e já está visível para todos!
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </div>
      );
    }

    // Avaliação recebida no perfil de parceiro (trigger trg_notify_partner_review,
    // type 'review_received', payload { authorId, rating }). Leva ao painel do
    // parceiro, onde as avaliações recebidas são listadas.
    if (n.type === "review_received") {
      const rating = (n.payload as { rating?: number }).rating;
      return (
        <Link key={n.id} to="/parceiro/painel" className={cardClassName}>
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--sun)]/15 text-[var(--sun)]">
            ★
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              {t("notifications.reviewReceivedText")}
              {rating ? ` (${rating}★)` : ""}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </Link>
      );
    }

    // Interesse/reserva recebido no perfil de parceiro (RPC create_partner_lead,
    // type 'partner_lead'). Leva ao painel, seção de leads.
    if (n.type === "partner_lead") {
      return (
        <Link key={n.id} to="/parceiro/painel" className={cardClassName}>
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
            <Bell size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm">{t("notifications.partnerLeadText")}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </Link>
      );
    }

    // SOS de um amigo: destaque vermelho, abre o mapa do Explorar.
    if (n.type === "sos") {
      const payload = n.payload as { userId?: string; name?: string };
      return (
        <Link
          key={n.id}
          to="/explorar"
          search={payload.userId ? { amigo: payload.userId } : {}}
          className="flex items-center gap-3 rounded-2xl border-2 border-red-500 bg-red-50 p-3 shadow-card dark:bg-red-950/30">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-600 text-white">
            <Siren size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-red-700 dark:text-red-300">
              {payload.name || t("profile.title")} {t("notifications.sosText", "pediu socorro (SOS)")}
            </div>
            <div className="text-xs text-muted-foreground">
              {t("notifications.sosHint", "Toque para ver a posição dele no mapa.")}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" />}
        </Link>
      );
    }
    // "Bora agora?": convite de um amigo (ou "fulano topou" o meu convite).
    if (n.type === "bora_agora" || n.type === "bora_agora_going") {
      const payload = n.payload as { name?: string; activityType?: string; note?: string; placeName?: string };
      const going = n.type === "bora_agora_going";
      const mod = boraModalidade(payload.activityType ?? "");
      return (
        <Link
          key={n.id}
          to="/explorar"
          hash="bora-calls"
          className="flex items-center gap-3 rounded-2xl border-2 border-[#f97316]/50 bg-card p-3 shadow-card">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f97316] text-lg text-white">
            {going ? "🙋" : "📣"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">
              {going
                ? `${payload.name || "Um amigo"} topou o seu convite de ${mod.label.toLowerCase()}!`
                : `${payload.name || "Um amigo"} quer fazer ${mod.emoji} ${mod.label.toLowerCase()}. Bora?`}
            </div>
            {!going && (payload.placeName || payload.note) && (
              <div className="line-clamp-2 text-xs text-muted-foreground">
                {[payload.placeName && `📍 ${payload.placeName}`, payload.note].filter(Boolean).join(" · ")}
              </div>
            )}
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-[#f97316]" />}
        </Link>
      );
    }
    // Mensagem privada recebida (chat). Leva direto à conversa com o remetente.
    if (n.type === "direct_message") {
      const payload = n.payload as { sender_id?: string; sender_name?: string; preview?: string };
      const card = (
        <>
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
            <MessageCircle size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{payload.sender_name || t("profile.title")}</span>{" "}
              {t("notifications.directMessageText", "enviou uma mensagem")}
            </div>
            {payload.preview && (
              <div className="truncate text-xs text-muted-foreground">{payload.preview}</div>
            )}
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </>
      );
      if (payload.sender_id) {
        return (
          <Link key={n.id} to="/chat/$userId" params={{ userId: payload.sender_id }} className={cardClassName}>
            {card}
          </Link>
        );
      }
      return <div key={n.id} className={cardClassName}>{card}</div>;
    }

    // Campanha da loja virtual (broadcast admin). payload { campaignId, title,
    // imageUrl, ctaUrl, partnerId }. Toque abre o link ou o perfil do parceiro.
    if (n.type === "campaign") {
      const payload = n.payload as { campaignId?: string; title?: string; imageUrl?: string; ctaUrl?: string; partnerId?: string };
      const card = (
        <>
          {payload.imageUrl ? (
            <img src={resolveAsset(payload.imageUrl)} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
          ) : (
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
              <Store size={16} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              <span className="font-semibold">{payload.title || t("startCampaign.label", "Oferta de parceiro")}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">{t("startCampaign.label", "Oferta de parceiro")}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </>
      );
      // Ao tocar: leva à tela de detalhe da oferta (dentro do app). Fallback
      // para a Comunidade se, por algum motivo, não houver campaignId.
      if (payload.campaignId) {
        return (
          <Link key={n.id} to="/oferta/$campaignId" params={{ campaignId: payload.campaignId }} className={cardClassName}>
            {card}
          </Link>
        );
      }
      return (
        <Link key={n.id} to="/comunidade" className={cardClassName}>
          {card}
        </Link>
      );
    }

    // Recompensa de indicação: o indicador ganhou um cupom porque alguém
    // aceitou o convite. payload { couponCode, percent }. Leva ao perfil,
    // onde ficam a seção de indicação e o cupom ganho.
    if (n.type === "referral_reward") {
      const payload = n.payload as { couponCode?: string; percent?: number };
      return (
        <Link key={n.id} to="/perfil" className={cardClassName}>
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--sun)]/15 text-lg text-[var(--sun)]">
            🎁
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm">
              {t("notifications.referralRewardText", {
                defaultValue: "Alguém aceitou seu convite! Você ganhou um cupom de {{percent}}% de desconto.",
                percent: payload.percent ?? 0,
              })}
            </div>
            {payload.couponCode && (
              <div className="mt-0.5 text-xs font-semibold text-[var(--sun)]">{payload.couponCode}</div>
            )}
            <div className="mt-0.5 text-xs text-muted-foreground">
              {new Date(n.created_at).toLocaleString("pt-BR")}
            </div>
          </div>
          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        </Link>
      );
    }

    // Fallback genérico para tipos de notificação futuros/desconhecidos.
    return (
      <div key={n.id} className={cardClassName}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <Bell size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm">{t("notifications.genericText")}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {new Date(n.created_at).toLocaleString("pt-BR")}
          </div>
        </div>
        {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
      </div>
    );
  }

  return (
    <div className="pb-12">
      <div className="bg-gradient-forest px-5 pb-4 text-white">
        <StatusBar light />
        <div className="flex items-center justify-between pt-2">
          <Link to="/" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 backdrop-blur-md">
            <ArrowLeft size={16} />
          </Link>
          <span className="text-xs font-medium uppercase tracking-widest text-white/70">
            {t("notifications.title")}
          </span>
          <span className="w-9" />
        </div>
      </div>

      <section className="px-5 mt-4 space-y-2">
        {isLoading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl bg-card p-5 text-center text-xs text-muted-foreground shadow-card">
            {t("notifications.empty")}
          </div>
        ) : (
          notifications.map(renderNotification)
        )}
      </section>
      <FollowBackDialog target={followBack} onClose={() => setFollowBack(null)} />
    </div>
  );
}
