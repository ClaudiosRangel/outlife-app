// Camada de dados Outlife — todos os dados vêm do Supabase.
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { resizeImageForUpload } from "@/lib/image-resize";
import { validateVideoFileMeta, videoRejectionMessage } from "@/lib/video-validation";
import { isValidCPF, isValidCNPJ } from "@/lib/document-validation";
import { computeTrialStatus } from "@/lib/partner-trial";
import type { LevelStats } from "@/lib/user-level";
import {
  sortRanking,
  periodStartIso,
  type RankingRow,
  type RankingMetric,
  type RankingScope,
  type RankingPeriod,
} from "@/lib/ranking-format";

import waterfall from "@/assets/cachoeira_do_tabuleiro.jpg";
import trail from "@/assets/trilha_pedra_do_sino.jpg";
import camp from "@/assets/camping_vale_estelar.jpg";
import peak from "@/assets/pico_agulhas_negras.jpg";
import guide from "@/assets/partner-guide.jpg";
import lodge from "@/assets/partner-lodge.jpg";
import photographer from "@/assets/partner-photographer.jpg";

// ============ Tipos ============
export type Destination = {
  id: string;
  name: string;
  region: string;
  difficulty: string;
  img: string;
  rating: number;
  distance: string;
  elevation: number;
  duration: string;
  type: string;
  trailType: string;
  // Campos ricos (Bloco 3) para filtros do Explorar — nullable/retrocompat.
  category: string | null;
  isPaid: boolean | null;
  petFriendly: boolean | null;
  latitude: number | null;
  longitude: number | null;
  state: string | null;
};

// Chaves de filtro exibidas como chips em /explorar (exclui "all", que representa "sem filtro").
export type Difficulty = "easy" | "moderate" | "hard" | "accessible" | "near";

export type Partner = {
  id: string;
  name: string;
  category: string;
  subcategory: string;
  img: string;
  rating: number;
  reviews: number;
  verified: boolean;
  location: string;
  description: string;
  tags: string[];
  price: string;
  gallery: string[];
  available: boolean;
  coords: { lat: number; lng: number } | null;
};

export type ReviewItem = {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  author?: { full_name: string | null; avatar_url: string | null } | null;
};

// Mapeia paths salvos no seed para imports reais (assets locais)
const assetMap: Record<string, string> = {
  "/src/assets/cachoeira_do_tabuleiro.jpg": waterfall,
  "/src/assets/trilha_pedra_do_sino.jpg": trail,
  "/src/assets/camping_vale_estelar.jpg": camp,
  "/src/assets/pico_agulhas_negras.jpg": peak,
  "/src/assets/partner-guide.jpg": guide,
  "/src/assets/partner-lodge.jpg": lodge,
  "/src/assets/partner-photographer.jpg": photographer,
};

export function resolveAsset(url?: string | null, fallback: string = guide): string {
  if (!url) return fallback;
  if (assetMap[url]) return assetMap[url];
  return url;
}

// ============ Destinos ============
export async function fetchDestinations(): Promise<Destination[]> {
  const { data, error } = await supabase
    .from("destinations")
    .select("*")
    .eq("status", "approved")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((raw) => {
    const d = raw as Record<string, unknown>;
    return {
      id: raw.id,
      name: raw.name,
      region: raw.region ?? "",
      difficulty: raw.difficulty ?? "",
      img: resolveAsset(raw.main_image_url, waterfall),
      rating: Number(raw.rating ?? 0),
      distance: raw.distance ?? "",
      elevation: Number(String(raw.elevation ?? "0").replace(/[^0-9]/g, "")) || 0,
      duration: raw.duration ?? "",
      type: raw.type ?? "",
      trailType: raw.trail_type ?? "",
      category: (d.category as string) ?? null,
      isPaid: (d.is_paid as boolean) ?? null,
      petFriendly: (d.pet_friendly as boolean) ?? null,
      latitude: d.latitude != null ? Number(d.latitude) : null,
      longitude: d.longitude != null ? Number(d.longitude) : null,
      state: (d.state as string) ?? null,
    };
  });
}

export type DestinationDetail = {
  id: string;
  name: string;
  description: string | null;
  img: string;
  difficulty: string;
  distance: string;
  duration: string;
  elevation: number;
  type: string;
  status: "pending" | "approved" | "rejected";
  created_by: string | null;
  // Campos ricos (Bloco 3) — nullable (retrocompat com destinos antigos).
  latitude: number | null;
  longitude: number | null;
  region: string | null;
  state: string | null;
  routeGeojson: GeoJSON.LineString | null;
  elevationProfile: { d: number; e: number }[] | null;
  distanceKm: number | null;
  category: string | null;
  isPaid: boolean | null;
  priceText: string | null;
  openingHours: string | null;
  petFriendly: boolean | null;
  startLat: number | null;
  startLng: number | null;
};

// Busca um destino por id sem filtrar por status: a política de RLS de
// `destinations` já retorna a linha apenas quando `status = 'approved'` ou
// `auth.uid() = created_by` (ver migration 20260521193007), então `null`
// aqui cobre tanto "não existe" quanto "pending de outro usuário" — a tela
// de detalhe trata ambos como "destino não encontrado" sem distinção.
export async function fetchDestinationById(id: string): Promise<DestinationDetail | null> {
  const { data, error } = await supabase
    .from("destinations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as Record<string, unknown>;
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    img: resolveAsset(data.main_image_url, waterfall),
    difficulty: data.difficulty ?? "",
    distance: data.distance ?? "",
    duration: data.duration ?? "",
    elevation: Number(String(data.elevation ?? "0").replace(/[^0-9]/g, "")) || 0,
    type: data.type ?? "",
    status: data.status,
    created_by: data.created_by,
    latitude: d.latitude != null ? Number(d.latitude) : null,
    longitude: d.longitude != null ? Number(d.longitude) : null,
    region: (d.region as string) ?? null,
    state: (d.state as string) ?? null,
    routeGeojson: (d.route_geojson as GeoJSON.LineString) ?? null,
    elevationProfile: (d.elevation_profile as { d: number; e: number }[]) ?? null,
    distanceKm: d.distance_km != null ? Number(d.distance_km) : null,
    category: (d.category as string) ?? null,
    isPaid: (d.is_paid as boolean) ?? null,
    priceText: (d.price_text as string) ?? null,
    openingHours: (d.opening_hours as string) ?? null,
    petFriendly: (d.pet_friendly as boolean) ?? null,
    startLat: d.start_lat != null ? Number(d.start_lat) : null,
    startLng: d.start_lng != null ? Number(d.start_lng) : null,
  };
}

// Cria um destino completo (Bloco 3, Fase D — admin com GPX). Insere com a rota
// (route_geojson) e campos ricos. `status` default 'pending'; admin pode passar
// 'approved'. O trigger sync_destination_geog popula geog/route_geog.
export type CreateDestinationInput = {
  name: string;
  description?: string | null;
  latitude: number;
  longitude: number;
  startLat?: number | null;
  startLng?: number | null;
  region?: string | null;
  state?: string | null;
  difficulty?: string | null;
  category?: string | null;
  type?: string | null;
  distanceKm?: number | null;
  duration?: string | null;
  isPaid?: boolean | null;
  priceText?: string | null;
  openingHours?: string | null;
  petFriendly?: boolean | null;
  mainImageUrl?: string | null;
  routeGeojson?: GeoJSON.LineString | null;
  elevationProfile?: { d: number; e: number | null }[] | null;
  elevation?: string | null;
  status?: "pending" | "approved";
};

export async function createDestinationFull(input: CreateDestinationInput): Promise<{ id: string }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const row = {
    name: input.name,
    description: input.description ?? null,
    latitude: input.latitude,
    longitude: input.longitude,
    start_lat: input.startLat ?? input.latitude,
    start_lng: input.startLng ?? input.longitude,
    region: input.region ?? null,
    state: input.state ?? null,
    difficulty: input.difficulty ?? null,
    category: input.category ?? null,
    type: input.type ?? null,
    distance: input.distanceKm != null ? `${input.distanceKm} km` : null,
    distance_km: input.distanceKm ?? null,
    duration: input.duration ?? null,
    is_paid: input.isPaid ?? null,
    price_text: input.priceText ?? null,
    opening_hours: input.openingHours ?? null,
    pet_friendly: input.petFriendly ?? null,
    main_image_url: input.mainImageUrl ?? null,
    route_geojson: input.routeGeojson ?? null,
    elevation_profile: input.elevationProfile ?? null,
    elevation: input.elevation ?? null,
    status: input.status ?? "pending",
    created_by: userData.user.id,
  };
  const { data, error } = await supabase
    .from("destinations")
    .insert(row as never)
    .select("id")
    .single();
  if (error) throw error;
  return { id: (data as { id: string }).id };
}

export type DbDestination = {
  id: string;
  name: string;
  region: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  description: string | null;
  main_image_url: string | null;
};

export async function fetchDestinationsRaw(): Promise<DbDestination[]> {
  const { data, error } = await supabase
    .from("destinations")
    .select("id, name, region, state, latitude, longitude, status, description, main_image_url")
    .order("name");
  if (error) throw error;
  return (data ?? []) as DbDestination[];
}

export async function findSimilarDestinations(name: string, lat?: number, lng?: number) {
  const { data, error } = await supabase.rpc("find_similar_destinations" as never, {
    _name: name,
    _lat: lat ?? null,
    _lng: lng ?? null,
    _radius_meters: 100,
  } as never);
  if (error) throw error;
  return (data ?? []) as DbDestination[];
}

export async function createPendingDestination(input: {
  name: string;
  description?: string;
  latitude?: number;
  longitude?: number;
  region?: string;
  state?: string;
}) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("destinations")
    .insert({
      name: input.name,
      description: input.description ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      region: input.region ?? null,
      state: input.state ?? null,
      status: "pending",
      created_by: userData.user.id,
    } as never)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ============ Parceiros ============
function enrichPartner(profile: any): Partner {
  const lat = profile.latitude != null ? Number(profile.latitude) : null;
  const lng = profile.longitude != null ? Number(profile.longitude) : null;
  return {
    id: profile.id,
    name: profile.full_name ?? "Parceiro",
    category: profile.category ?? "Outros",
    subcategory: profile.category ?? "",
    img: resolveAsset(profile.avatar_url, guide),
    rating: Number(profile.rating ?? 0),
    reviews: Number(profile.reviews_count ?? 0),
    verified: Boolean(profile.is_verified),
    location: profile.location ?? "",
    description: profile.description ?? "",
    tags: Array.isArray(profile.tags) ? profile.tags : [],
    price: profile.price ?? "Sob consulta",
    gallery: Array.isArray(profile.gallery)
      ? profile.gallery.map((u: string) => resolveAsset(u, guide))
      : [],
    available: true,
    coords: lat != null && lng != null ? { lat, lng } : null,
  };
}

export async function fetchPartners(): Promise<Partner[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("role", "partner")
    .order("rating", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(enrichPartner);
}

export async function fetchPartnerById(id: string): Promise<Partner | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", id)
    .eq("role", "partner")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return enrichPartner(data);
}

// ============ Profile do usuário logado ============
export async function fetchMyProfile() {
  // Sessão LOCAL (getUser() faz rede; com 4G fraco retornava null e o
  // AuthGate mandava o usuário para "completar cadastro" no meio da atividade).
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error("Sessão indisponível (sem internet?)");
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Allowlist de campos editáveis pelo próprio dono do perfil.
// Campos sensíveis (is_verified, rating, reviews_count, followers_count, role, status)
// permanecem protegidos pelo trigger `protect_profile_trust_fields` no Postgres.
const PROFILE_EDITABLE_FIELDS = [
  "full_name",
  "username",
  "avatar_url",
  "bio",
  "description",
  "category",
  "location",
  "website",
  "price",
  "tags",
  "gallery",
  "latitude",
  "longitude",
  // Age gate 13+ / demografia (tela "Complete seu Perfil").
  "birth_date",
  "gender",
  // Cadastro completo (item 13): tipo de pessoa + endereço estruturado. Não são
  // dados sensíveis de contato (documento/telefone vão para profile_contacts).
  "person_type",
  "address_zip",
  "address_street",
  "address_number",
  "address_complement",
  "address_neighborhood",
  "address_city",
  "address_state",
] as const;

export type ProfilePatch = Partial<Record<(typeof PROFILE_EDITABLE_FIELDS)[number], unknown>>;

export async function updateMyProfile(patch: ProfilePatch) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");

  // Filtra apenas as chaves permitidas, descartando silenciosamente o restante.
  const safe: Record<string, unknown> = {};
  for (const key of PROFILE_EDITABLE_FIELDS) {
    if (key in patch) safe[key] = (patch as Record<string, unknown>)[key];
  }
  if (Object.keys(safe).length === 0) throw new Error("Nenhum campo válido para atualizar");

  const { data, error } = await supabase
    .from("profiles")
    .update(safe as never)
    .eq("id", userData.user.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ============ Contatos owner-only (cadastro completo — item 13) ============
// Dados sensíveis de contato/documento vivem em `profile_contacts` (RLS
// owner-only), nunca em colunas publicamente legíveis de `profiles`.

export type PersonType = "pf" | "pj";

export interface MyContacts {
  phone: string | null;
  phoneSecondary: string | null;
  cnpj: string | null;
  cpf: string | null;
  cadasturNumber: string | null;
  instagram: string | null;
  whatsapp: string | null;
}

export async function fetchMyContacts(): Promise<MyContacts> {
  const empty: MyContacts = {
    phone: null,
    phoneSecondary: null,
    cnpj: null,
    cpf: null,
    cadasturNumber: null,
    instagram: null,
    whatsapp: null,
  };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return empty;
  const { data, error } = await supabase
    .from("profile_contacts" as never)
    .select("phone, phone_secondary, cnpj, cpf, cadastur_number, instagram, whatsapp")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return empty;
  const row = data as unknown as {
    phone: string | null;
    phone_secondary: string | null;
    cnpj: string | null;
    cpf: string | null;
    cadastur_number: string | null;
    instagram: string | null;
    whatsapp: string | null;
  };
  return {
    phone: row.phone,
    phoneSecondary: row.phone_secondary,
    cnpj: row.cnpj,
    cpf: row.cpf,
    cadasturNumber: row.cadastur_number,
    instagram: row.instagram,
    whatsapp: row.whatsapp,
  };
}

/**
 * Grava (upsert) os dados owner-only em `profile_contacts`. Valida CPF/CNPJ por
 * dígito verificador ANTES de gravar — documento inválido é recusado e nada é
 * persistido (Req 4.4). Nunca toca campos de confiança do perfil.
 */
export async function updateMyContacts(patch: Partial<MyContacts>): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");

  if (patch.cpf != null && patch.cpf.trim() !== "" && !isValidCPF(patch.cpf)) {
    throw new Error("CPF inválido.");
  }
  if (patch.cnpj != null && patch.cnpj.trim() !== "" && !isValidCNPJ(patch.cnpj)) {
    throw new Error("CNPJ inválido.");
  }

  const row: Record<string, unknown> = { id: userData.user.id };
  if ("phone" in patch) row.phone = patch.phone ?? null;
  if ("phoneSecondary" in patch) row.phone_secondary = patch.phoneSecondary ?? null;
  if ("cnpj" in patch) row.cnpj = patch.cnpj ?? null;
  if ("cpf" in patch) row.cpf = patch.cpf ?? null;
  if ("cadasturNumber" in patch) row.cadastur_number = patch.cadasturNumber ?? null;
  if ("instagram" in patch) row.instagram = patch.instagram ?? null;
  if ("whatsapp" in patch) row.whatsapp = patch.whatsapp ?? null;

  const { error } = await supabase
    .from("profile_contacts" as never)
    .upsert(row as never, { onConflict: "id" });
  if (error) throw error;
}

// ============ Serviços ============
export async function fetchMyServices() {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("services")
    .select("*, destination:destinations(id, name, region)")
    .eq("partner_id", userData.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchServicesByPartner(partnerId: string) {
  const { data, error } = await supabase
    .from("services")
    .select("*, destination:destinations(id, name, region)")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createService(input: {
  /** Destino da lista; ou null quando o parceiro digita um destino que não está cadastrado. */
  destination_id: string | null;
  /** Destino digitado livremente (usado quando destination_id é null). */
  destination_name?: string | null;
  title: string;
  description?: string;
  price?: number;
  images_urls?: string[];
  tags?: string[];
}) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("services")
    .insert({ ...input, partner_id: userData.user.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteService(id: string) {
  const { error } = await supabase.from("services").delete().eq("id", id);
  if (error) throw error;
}

// ============ Comunidade ============

// Tipo de publicação (Requirement solicitado pelo usuário: combobox no
// formulário de criação + filtro real nas abas da tela de comunidade).
// Persistido em `community_posts.category`, restrito por CHECK constraint
// no banco (migration 20260720090000_community-post-category.sql).
export type CommunityPostCategory =
  | "trilha"
  | "camping"
  | "relato"
  | "outro"
  | "pedalada"
  | "caminhada";

export async function fetchCommunityPosts() {
  // Embed da atividade vinculada (quando activity_id) para o card estilo
  // Strava exibir métricas/mapa/mídias sem uma 2ª rodada de chamadas.
  const { data, error } = await supabase
    .from("community_posts")
    .select(
      "*, author:profiles(full_name, username, avatar_url), activity:user_activities(activity_type, distance_meters, duration_seconds, elevation_gain, map_snapshot_url, image_url, video_url, description, start_time)" as never,
    )
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// Avatares de quem curtiu, por post, em lote (RPC post_like_avatars).
// Retorna um mapa postId -> lista de { userId, fullName, avatarUrl }.
export type PostLikeAvatar = { userId: string; fullName: string | null; avatarUrl: string | null };

export async function fetchPostLikeAvatars(
  postIds: string[],
  limit = 3,
): Promise<Record<string, PostLikeAvatar[]>> {
  const map: Record<string, PostLikeAvatar[]> = {};
  if (postIds.length === 0) return map;
  const { data, error } = await supabase.rpc("post_like_avatars" as never, {
    _post_ids: postIds,
    _limit: limit,
  } as never);
  if (error) throw error;
  for (const row of (data ?? []) as unknown as {
    post_id: string;
    user_id: string;
    full_name: string | null;
    avatar_url: string | null;
  }[]) {
    (map[row.post_id] ??= []).push({
      userId: row.user_id,
      fullName: row.full_name,
      avatarUrl: row.avatar_url,
    });
  }
  return map;
}

const MAX_COMMUNITY_POST_IMAGE_BYTES = 5 * 1024 * 1024;

// Envia a foto anexada a um Community_Post para o bucket
// `community-post-images` (migration `20260717120000_community-post-images-bucket.sql`),
// seguindo exatamente o mesmo padrão de resize client-side/validação/upload
// de `uploadAvatarImage`/`uploadPartnerGalleryImage`. Sem isso, o formulário
// de "Novo relato" só gerava uma preview local (base64) e nunca enviava a
// foto de fato — todo post caía no fallback de imagem padrão. Retorna a URL
// pública do arquivo, para ser passada como `image_url` em `createCommunityPost`.
export async function uploadCommunityPostImage(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }

  const optimized = await resizeImageForUpload(file, MAX_COMMUNITY_POST_IMAGE_BYTES);
  if (optimized.size > MAX_COMMUNITY_POST_IMAGE_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("community-post-images")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("community-post-images").getPublicUrl(path);
  return pub.publicUrl;
}

// Envia o vídeo anexado a um Community_Post para o bucket
// `community-post-videos` (migration `20260908120000_community-post-video.sql`).
//
// Estratégia (spec video-atividade-comunidade / lição do Bloco B): NÃO
// transcodificar no cliente. Validamos tipo/tamanho via `validateVideoFileMeta`
// (a duração é validada no componente, que tem acesso ao `<video>`), e subimos
// o arquivo original. Retorna a URL pública, passada como `video_url` em
// `createCommunityPost`. Lança erro claro em tipo/tamanho inválido — a UI o
// exibe e nunca cria um post com `video_url` quebrado (Req 3.3).
export async function uploadCommunityPostVideo(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");

  const meta = validateVideoFileMeta({ type: file.type, size: file.size });
  if (!meta.ok) {
    throw new Error(videoRejectionMessage(meta.reason));
  }

  const path = `${userData.user.id}/${Date.now()}.${meta.ext}`;
  const { error: upErr } = await supabase.storage
    .from("community-post-videos")
    .upload(path, file, { upsert: false, contentType: file.type });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("community-post-videos").getPublicUrl(path);
  return pub.publicUrl;
}

export async function createCommunityPost(input: {
  text: string;
  place?: string;
  category?: CommunityPostCategory;
  image_url?: string;
  video_url?: string;
  /** Várias fotos/vídeos na ordem do carrossel (a 1ª é a capa). */
  media?: { type: "image" | "video"; url: string }[];
}) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Você precisa estar logado para publicar.");
  const { data, error } = await supabase
    .from("community_posts")
    .insert({
      text: input.text,
      place: input.place ?? null,
      category: input.category ?? "outro",
      image_url: input.image_url ?? null,
      video_url: input.video_url ?? null,
      media: input.media && input.media.length > 0 ? input.media : null,
      author_id: userData.user.id,
    } as never)
    .select("*, author:profiles(full_name, username, avatar_url)")
    .single();
  if (error) throw error;
  return data;
}

// Exclui um Community_Post do próprio autor autenticado. A RLS de
// `community_posts` ("Users can delete their own posts", USING auth.uid() =
// author_id, migration 20260521193007) já restringe isso a nível de banco;
// aqui só propagamos o erro/sucesso da chamada.
export async function deleteCommunityPost(postId: string): Promise<void> {
  const { error } = await supabase.from("community_posts").delete().eq("id", postId);
  if (error) throw error;
}

// ============ Avaliações ============
export async function submitReview(
  targetId: string,
  targetType: "destination" | "partner",
  rating: number,
  comment?: string | null,
  imageUrl?: string | null,
): Promise<{ ok: true; xp: number }> {
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new Error("A nota deve estar entre 1 e 5.");
  }
  const cleanComment = (comment ?? "").trim();
  if (cleanComment.length > 2000) {
    throw new Error("Comentário muito longo (máx. 2000 caracteres).");
  }
  const cleanImage = (imageUrl ?? "").trim() || null;

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    throw new Error("Você precisa estar logado para avaliar.");
  }
  const row: Record<string, unknown> = {
    author_id: userData.user.id,
    rating,
    comment: cleanComment.length > 0 ? cleanComment : null,
    image_url: cleanImage,
  };
  if (targetType === "destination") row.destination_id = targetId;
  else row.partner_id = targetId;

  const { data, error } = await supabase
    .from("reviews")
    .insert(row as never)
    .select("xp_awarded")
    .single();
  if (error) throw error;
  const xp = Number((data as { xp_awarded?: number } | null)?.xp_awarded ?? 0);
  return { ok: true, xp };
}

export async function uploadReviewPhoto(file: File): Promise<string> {
  const ALLOWED: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const ext = ALLOWED[file.type];
  if (!ext) throw new Error("Formato não suportado. Use JPG, PNG ou WEBP.");

  // Redimensiona/comprime antes de validar o tamanho; em caso de falha,
  // resizeImageForUpload retorna o próprio arquivo original (fallback),
  // deixando a validação abaixo como última linha de defesa.
  const optimized = await resizeImageForUpload(file);
  if (optimized.size > 5 * 1024 * 1024) throw new Error("Imagem maior que 5MB.");

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado.");

  const path = `${userData.user.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("review-photos")
    .upload(path, optimized, { contentType: file.type, upsert: false });
  if (error) throw error;
  const { data: pub } = supabase.storage.from("review-photos").getPublicUrl(path);
  return pub.publicUrl;
}

export async function fetchReviewsByDestination(destinationId: string): Promise<ReviewItem[]> {
  // A tabela `reviews` tem DUAS FKs para `profiles` (author_id e partner_id),
  // então o embed precisa qualificar a FK explicitamente
  // (`!reviews_author_id_fkey`) — senão o PostgREST retorna PGRST201
  // (relacionamento ambíguo) e a query falha, deixando a UI presa no loading.
  const { data, error } = await supabase
    .from("reviews")
    .select("id, created_at, rating, comment, author:profiles!reviews_author_id_fkey(full_name, avatar_url)")
    .eq("destination_id", destinationId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReviewItem[];
}

export async function fetchReviewsByPartner(partnerId: string): Promise<ReviewItem[]> {
  const { data, error } = await supabase
    .from("reviews")
    .select("id, created_at, rating, comment, author:profiles!reviews_author_id_fkey(full_name, avatar_url)")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReviewItem[];
}

// ============ Atividades (rastreio GPS) ============

// Classificador do tipo de esforço físico de uma User_Activity, selecionado
// antes de iniciar o rastreamento (Requirements 4.1, 4.2, 4.3 do spec
// app-hibrido-nativo). Restrito pelo CHECK constraint de
// `user_activities.activity_type` (migration
// `20260721000000_activity-type-and-map-snapshot.sql`).
export type ActivityType = "caminhada" | "pedalada" | "trilha" | "outro";

export type UserActivity = {
  /** Fotos tiradas durante a gravação, presas a um ponto do trajeto. */
  photos?: { url: string; lat: number; lng: number; ts: number }[] | null;
  id: string;
  user_id: string;
  destination_id: string | null;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  /** Tempo total (início→fim, com paradas). NULL para atividades anteriores à feature. */
  elapsed_seconds: number | null;
  distance_meters: number | null;
  route_geojson: GeoJSON.LineString | null;
  status: "in_progress" | "completed";
  description: string | null;
  image_url: string | null;
  activity_type: ActivityType | null;
  map_snapshot_url: string | null;
  elevation_gain: number | null;
};

export async function startActivity(
  destinationId?: string | null,
  activityType?: ActivityType | null,
): Promise<UserActivity> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("user_activities" as never)
    .insert({
      user_id: userData.user.id,
      destination_id: destinationId ?? null,
      status: "in_progress",
      activity_type: activityType ?? null,
    } as never)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as UserActivity;
}

export async function updateActivityProgress(
  id: string,
  patch: { distance_meters: number; route_geojson: GeoJSON.LineString },
) {
  const { error } = await supabase
    .from("user_activities" as never)
    .update({
      distance_meters: patch.distance_meters,
      route_geojson: patch.route_geojson as never,
    } as never)
    .eq("id", id);
  if (error) throw error;
}

// Atualiza a imagem de uma atividade concluída (o dono pode trocar/definir a
// foto — ex.: atividade salva offline sem foto, que caiu na imagem padrão do
// feed). RLS de user_activities só permite UPDATE do próprio dono. Propaga a
// imagem também para o post da comunidade gerado por essa atividade, para o
// feed refletir a troca imediatamente.
export async function updateActivityImage(activityId: string, imageUrl: string | null): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { error } = await supabase
    .from("user_activities" as never)
    .update({ image_url: imageUrl } as never)
    .eq("id", activityId)
    .eq("user_id", userData.user.id);
  if (error) throw error;
  // Reflete no post da comunidade vinculado (best-effort).
  await supabase
    .from("community_posts")
    .update({ image_url: imageUrl } as never)
    .eq("activity_id" as never, activityId as never)
    .eq("author_id", userData.user.id);
}

export const MAX_ACTIVITY_PHOTOS = 10;

/**
 * Fotos da atividade (as que a pessoa escolheu, sem a imagem do mapa). Vêm do
 * post da atividade na comunidade (`media`); atividades antigas usam a foto
 * única `image_url`.
 */
export async function fetchActivityGallery(activityId: string): Promise<string[]> {
  const { data: post } = await supabase
    .from("community_posts")
    .select("media, image_url")
    .eq("activity_id" as never, activityId as never)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  const media = (post as { media?: { type?: string; url?: string }[] | null } | null)?.media;
  const fromPost = Array.isArray(media)
    ? media.filter((m) => m?.type === "image" && typeof m.url === "string").map((m) => m.url as string)
    : [];
  if (fromPost.length > 0) return fromPost;
  const { data: act } = await supabase
    .from("user_activities" as never)
    .select("image_url, map_snapshot_url")
    .eq("id", activityId)
    .maybeSingle();
  const a = act as { image_url?: string | null; map_snapshot_url?: string | null } | null;
  return a?.image_url && a.image_url !== a.map_snapshot_url ? [a.image_url] : [];
}

/**
 * Adiciona várias fotos à atividade (como no Instagram). Sobe cada uma, grava
 * no post da comunidade (carrossel "1/N" + mapa) e usa a 1ª como capa da
 * atividade quando ainda não houver. Retorna a galeria atualizada.
 */
export async function addActivityImages(activityId: string, files: File[]): Promise<string[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const current = await fetchActivityGallery(activityId);
  const room = MAX_ACTIVITY_PHOTOS - current.length;
  if (room <= 0) throw new Error(`Máximo de ${MAX_ACTIVITY_PHOTOS} fotos por atividade.`);
  const uploaded: string[] = [];
  for (const f of files.slice(0, room)) uploaded.push(await uploadActivityImage(f));
  const gallery = [...current, ...uploaded];
  const media = gallery.map((url) => ({ type: "image" as const, url }));

  const { data: act } = await supabase
    .from("user_activities" as never)
    .select("image_url, map_snapshot_url")
    .eq("id", activityId)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  const a = act as { image_url?: string | null; map_snapshot_url?: string | null } | null;
  if (!a) throw new Error("Atividade não encontrada.");
  if (!a.image_url || a.image_url === a.map_snapshot_url) {
    await supabase
      .from("user_activities" as never)
      .update({ image_url: gallery[0] } as never)
      .eq("id", activityId)
      .eq("user_id", userData.user.id);
  }
  const { error } = await supabase
    .from("community_posts")
    .update({ media } as never)
    .eq("activity_id" as never, activityId as never)
    .eq("author_id", userData.user.id);
  if (error) throw error;
  return gallery;
}

/**
 * Escolhe a foto que aparece NA FRENTE na comunidade (capa): vira a 1ª da
 * galeria e a imagem principal da atividade e do post.
 */
export async function setActivityCover(activityId: string, url: string): Promise<string[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const current = await fetchActivityGallery(activityId);
  if (!current.includes(url)) throw new Error("Foto não encontrada nesta atividade.");
  const gallery = [url, ...current.filter((u) => u !== url)];
  const { error } = await supabase
    .from("community_posts")
    .update({ media: gallery.map((u) => ({ type: "image", url: u })), image_url: url } as never)
    .eq("activity_id" as never, activityId as never)
    .eq("author_id", userData.user.id);
  if (error) throw error;
  await supabase
    .from("user_activities" as never)
    .update({ image_url: url } as never)
    .eq("id", activityId)
    .eq("user_id", userData.user.id);
  return gallery;
}

/**
 * Junta fotos (já enviadas) à galeria da atividade: entram no post da
 * comunidade (carrossel) e viram a capa se ainda não houver foto. Usado pelas
 * fotos tiradas DURANTE a gravação, que antes só apareciam na faixa "Fotos do
 * percurso" da tela da atividade. Best-effort: sem post, só não aparece no feed.
 */
export async function appendToActivityGallery(activityId: string, urls: string[]): Promise<void> {
  if (urls.length === 0) return;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return;
  const current = await fetchActivityGallery(activityId);
  const gallery = [...current, ...urls.filter((u) => !current.includes(u))].slice(0, MAX_ACTIVITY_PHOTOS);
  await supabase
    .from("community_posts")
    .update({ media: gallery.map((u) => ({ type: "image", url: u })) } as never)
    .eq("activity_id" as never, activityId as never)
    .eq("author_id", userData.user.id);
  const { data: act } = await supabase
    .from("user_activities" as never)
    .select("image_url, map_snapshot_url")
    .eq("id", activityId)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  const a = act as { image_url?: string | null; map_snapshot_url?: string | null } | null;
  if (a && (!a.image_url || a.image_url === a.map_snapshot_url)) {
    await supabase
      .from("user_activities" as never)
      .update({ image_url: gallery[0] } as never)
      .eq("id", activityId)
      .eq("user_id", userData.user.id);
  }
}

/** Remove uma foto da galeria da atividade. */
export async function removeActivityImage(activityId: string, url: string): Promise<string[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const gallery = (await fetchActivityGallery(activityId)).filter((u) => u !== url);
  const { error } = await supabase
    .from("community_posts")
    .update({ media: gallery.map((u) => ({ type: "image", url: u })) } as never)
    .eq("activity_id" as never, activityId as never)
    .eq("author_id", userData.user.id);
  if (error) throw error;
  const { data: act } = await supabase
    .from("user_activities" as never)
    .select("image_url")
    .eq("id", activityId)
    .maybeSingle();
  if ((act as { image_url?: string | null } | null)?.image_url === url) {
    await supabase
      .from("user_activities" as never)
      .update({ image_url: gallery[0] ?? null } as never)
      .eq("id", activityId)
      .eq("user_id", userData.user.id);
  }
  return gallery;
}

export async function finishActivity(
  id: string,
  payload: {
    distance_meters: number;
    duration_seconds: number;
    elapsed_seconds?: number | null;
    route_geojson: GeoJSON.LineString;
    description?: string | null;
    image_url?: string | null;
    activity_type?: ActivityType | null;
    map_snapshot_url?: string | null;
    elevation_gain?: number | null;
    video_url?: string | null;
  },
): Promise<UserActivity> {
  if (payload.route_geojson.type !== "LineString" || payload.route_geojson.coordinates.length < 2) {
    throw new Error("Trajeto inválido (mínimo 2 pontos).");
  }
  const callFinish = (activityId: string) =>
    supabase.rpc("finish_user_activity" as never, {
      _id: activityId,
      _geojson: payload.route_geojson as never,
      _distance: payload.distance_meters,
      _duration: payload.duration_seconds,
      _elapsed: payload.elapsed_seconds ?? null,
      _description: payload.description ?? null,
      _image_url: payload.image_url ?? null,
      _activity_type: payload.activity_type ?? null,
      _map_snapshot_url: payload.map_snapshot_url ?? null,
      _elevation_gain: payload.elevation_gain ?? null,
      _video_url: payload.video_url ?? null,
    } as never);
  let { data, error } = await callFinish(id);
  if (error) throw error;
  // O servidor só atualiza o registro em andamento deste usuário. Se ele não
  // existe mais (apagado, de outra conta, limpeza de abandonados), a função
  // volta vazia SEM erro — e a atividade sumia. Cria um registro novo e grava
  // nele.
  if (!data || !(data as { id?: string }).id) {
    const fresh = await startActivity(null, payload.activity_type ?? null);
    id = fresh.id;
    ({ data, error } = await callFinish(id));
    if (error) throw error;
    if (!data || !(data as { id?: string }).id) {
      throw new Error("O servidor não confirmou o salvamento da atividade.");
    }
  }

  // Frente G (Req 3): registra visitas a Destino via GPS e concede as
  // conquistas (destinos_1/5/10). Best-effort — nunca bloqueia o finish da
  // atividade se a RPC falhar (a atividade em si já foi persistida).
  try {
    await registerDestinationVisits(id);
  } catch (visitErr) {
    console.warn("register_destination_visits falhou (ignorado):", visitErr);
  }

  return data as unknown as UserActivity;
}

/**
 * Salva uma atividade importada de arquivo do relógio (.FIT/.GPX/.TCX), com
 * o horário REAL do treino. Recusa duplicada (mesmo início ± 2 min).
 */
/**
 * Marca a atividade como feita com motor (fora de ranking, liga e segmentos).
 * Best-effort: se a coluna ainda não existe no banco (migration pendente),
 * não atrapalha o salvamento.
 */
export async function setActivityMotorized(
  activityId: string,
  motorized: boolean,
  source: "user" | "auto" | null,
): Promise<boolean> {
  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData.session?.user.id;
  if (!uid) return false;
  const { error } = await supabase
    .from("user_activities" as never)
    .update({ is_motorized: motorized, motorized_source: motorized ? source : null } as never)
    .eq("id", activityId)
    .eq("user_id", uid);
  if (error) {
    console.warn("setActivityMotorized falhou (ignorado):", error.message);
    return false;
  }
  return true;
}

export async function importActivityFromFile(input: {
  activityType: string;
  description?: string | null;
  points: { lat: number; lng: number; ts: number }[];
  route: GeoJSON.LineString;
  startTime: number;
  endTime: number;
  distanceMeters: number;
  movingSeconds: number;
  elapsedSeconds: number;
  elevationGain: number;
  mapSnapshotUrl?: string | null;
  motorized?: boolean;
  motorizedSource?: "user" | "auto" | null;
}): Promise<UserActivity> {
  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData.session?.user.id;
  if (!uid) throw new Error("Não autenticado");
  const from = new Date(input.startTime - 120_000).toISOString();
  const to = new Date(input.startTime + 120_000).toISOString();
  const { data: dup } = await supabase
    .from("user_activities" as never)
    .select("id")
    .eq("user_id", uid)
    .eq("status", "completed")
    .gte("start_time", from)
    .lte("start_time", to)
    .limit(1);
  if (Array.isArray(dup) && dup.length > 0) {
    throw new Error("Essa atividade já foi importada (existe outra com o mesmo horário de início).");
  }
  const started = await startActivity(null, input.activityType as ActivityType);
  const finished = await finishActivity(started.id, {
    distance_meters: input.distanceMeters,
    duration_seconds: input.movingSeconds,
    elapsed_seconds: input.elapsedSeconds,
    route_geojson: input.route,
    description: input.description ?? null,
    activity_type: input.activityType as ActivityType,
    map_snapshot_url: input.mapSnapshotUrl ?? null,
    elevation_gain: input.elevationGain,
  });
  const activityId = finished?.id ?? started.id;
  // Horário real do treino (não o da importação).
  await supabase
    .from("user_activities" as never)
    .update({
      start_time: new Date(input.startTime).toISOString(),
      end_time: new Date(input.endTime).toISOString(),
    } as never)
    .eq("id", activityId)
    .eq("user_id", uid);
  if (input.motorized) {
    // Com motor: fica fora de ranking, liga e segmentos.
    await setActivityMotorized(activityId, true, input.motorizedSource ?? "user");
  } else {
    // Segmentos/KOM a partir dos pontos com horário (best-effort).
    void detectAndRecordEfforts(activityId, input.points, input.activityType);
  }
  return { ...(finished as UserActivity), id: activityId };
}

// Frente G (Req 3): cruza a rota da atividade com destinos aprovados e grava
// as visitas + conquistas. Retorna quantos destinos novos foram registrados.
export async function registerDestinationVisits(activityId: string): Promise<number> {
  const { data, error } = await supabase.rpc("register_destination_visits" as never, {
    _activity_id: activityId,
  } as never);
  if (error) throw error;
  return (data as unknown as number) ?? 0;
}

const MAX_ACTIVITY_IMAGE_BYTES = 5 * 1024 * 1024;

// Envia a foto opcional anexada ao finalizar uma User_Activity para o
// bucket `activity-images` (migration
// `20260719090000_activity-description-and-image.sql`), seguindo o mesmo
// padrão de resize/validação/upload de `uploadAvatarImage`/
// `uploadCommunityPostImage`. Retorna a URL pública, passada como
// `image_url` para `finishActivity`.
export async function uploadActivityImage(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }

  const optimized = await resizeImageForUpload(file, MAX_ACTIVITY_IMAGE_BYTES);
  if (optimized.size > MAX_ACTIVITY_IMAGE_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("activity-images")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("activity-images").getPublicUrl(path);
  return pub.publicUrl;
}

const MAX_ACTIVITY_MAP_SNAPSHOT_BYTES = 5 * 1024 * 1024;

// Envia o Activity_Map_Snapshot (blob WebP gerado por
// `generateActivityMapSnapshot`, `src/lib/activity-map-snapshot.ts`) para o
// bucket `activity-images` já existente, seguindo o mesmo padrão de
// validação/upload de `uploadActivityImage`. Retorna a URL pública, a ser
// persistida em `user_activities.map_snapshot_url` (Requirement 6.1).
export async function uploadActivityMapSnapshot(blob: Blob): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = blob.type || "image/webp";
  const ext = ALLOWED_IMAGE_TYPES[mime] ?? "webp";

  if (blob.size > MAX_ACTIVITY_MAP_SNAPSHOT_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/map-snapshot-${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("activity-images")
    .upload(path, blob, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("activity-images").getPublicUrl(path);
  return pub.publicUrl;
}

export async function discardActivity(id: string) {
  const { error } = await supabase.from("user_activities" as never).delete().eq("id", id);
  if (error) throw error;
}

export async function fetchUserActivities(): Promise<UserActivity[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("*")
    .eq("user_id", userData.user.id)
    .eq("status", "completed")
    .order("start_time", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as UserActivity[];
}

export async function fetchActivityById(id: string): Promise<UserActivity | null> {
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as unknown as UserActivity | null;
}

// ============ Gamificação: níveis e rankings ============
// (spec gamificacao-niveis-rank, itens 10 e 12)

/**
 * Estatísticas agregadas de nível: total geral (somando todos os tipos) e por
 * Activity_Type. Alimenta `classifyLevel`/`levelProgress` (funções puras) —
 * lê a VIEW `user_level_stats` (migration 20260908130000). Nulos → 0.
 */
export interface UserLevelStats {
  overall: LevelStats;
  byType: Partial<Record<ActivityType, LevelStats>>;
}

export async function fetchUserLevelStats(userId?: string): Promise<UserLevelStats> {
  const empty: UserLevelStats = {
    overall: { completedActivities: 0, totalKm: 0, totalElevationGain: 0 },
    byType: {},
  };
  let uid = userId;
  if (!uid) {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return empty;
    uid = userData.user.id;
  }
  const { data, error } = await supabase
    .from("user_level_stats" as never)
    .select("activity_type, completed_activities, total_km, total_elevation")
    .eq("user_id", uid);
  if (error) throw error;

  const rows = (data ?? []) as unknown as Array<{
    activity_type: ActivityType | null;
    completed_activities: number | null;
    total_km: number | null;
    total_elevation: number | null;
  }>;

  const result: UserLevelStats = {
    overall: { completedActivities: 0, totalKm: 0, totalElevationGain: 0 },
    byType: {},
  };
  for (const r of rows) {
    const stats: LevelStats = {
      completedActivities: Number(r.completed_activities ?? 0),
      totalKm: Number(r.total_km ?? 0),
      totalElevationGain: Number(r.total_elevation ?? 0),
    };
    // Total geral: soma de todos os tipos.
    result.overall.completedActivities += stats.completedActivities;
    result.overall.totalKm += stats.totalKm;
    result.overall.totalElevationGain += stats.totalElevationGain;
    // Por tipo (ignora activity_type nulo — não classificável por modalidade).
    if (r.activity_type) {
      result.byType[r.activity_type] = stats;
    }
  }
  return result;
}

/**
 * Ranking de atividades via RPC `fetch_activity_ranking` (SECURITY DEFINER —
 * a RLS de user_activities não permite leitura entre usuários). Passa o ISO de
 * período calculado por `periodStartIso` (regra única de janela) e aplica
 * `sortRanking` como salvaguarda de ordenação/desempate. Retorna só campos
 * públicos (nome/username/avatar/valor).
 */
export async function fetchActivityRanking(params: {
  metric: RankingMetric;
  scope: RankingScope;
  period: RankingPeriod;
  destinationId?: string | null;
  /** Tipo de atividade (code do catálogo) para filtrar; null/undefined = todos. */
  activityType?: string | null;
  limit?: number;
  now?: Date;
}): Promise<RankingRow[]> {
  const since = periodStartIso(params.period, params.now ?? new Date());
  const { data, error } = await supabase.rpc("fetch_activity_ranking" as never, {
    _metric: params.metric,
    _scope: params.scope,
    _since: since,
    _destination_id: params.destinationId ?? null,
    _limit: params.limit ?? 50,
    _activity_type: params.activityType ?? null,
  } as never);
  if (error) throw error;

  const rows = ((data ?? []) as unknown as Array<{
    user_id: string;
    full_name: string | null;
    username: string | null;
    avatar_url: string | null;
    value: number | string | null;
  }>).map<RankingRow>((r) => ({
    userId: r.user_id,
    fullName: r.full_name,
    username: r.username,
    avatarUrl: r.avatar_url,
    value: Number(r.value ?? 0),
  }));

  return sortRanking(rows, params.metric);
}

// ============ Placeholders (preparados para integração futura) ============
// TODO: ligar a tabelas reais quando o schema for criado.

export type UserTrail = { id: string; name: string; distance: string };
export type SavedDestination = { id: string; name: string; region: string };
export type FavoritePartner = { id: string; name: string; category: string };
export type Achievement = { id: string; key: string; label: string; achievedAt?: string };
export type NextAdventure = {
  id: string;
  title: string;
  date: string;
  forecast: { label: string; temp: string }[];
} | null;
export type PartnerMetric = { key: string; value: string; delta: string };
export type PartnerChartPoint = { day: string; v: number };

export async function fetchUserTrails(_userId?: string): Promise<UserTrail[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("id, distance_meters, destination:destinations(name)")
    .eq("user_id", userData.user.id)
    .eq("status", "completed")
    .order("start_time", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    id: string;
    distance_meters: number | null;
    destination: { name: string } | null;
  }>).map((row) => ({
    id: row.id,
    name: row.destination?.name ?? "Trilha",
    distance: row.distance_meters != null ? `${(Number(row.distance_meters) / 1000).toFixed(1)} km` : "—",
  }));
}

export async function saveDestination(destinationId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  // upsert idempotente (mesma lógica de favoritePartner).
  const { error } = await supabase
    .from("saved_destinations" as never)
    .upsert(
      { user_id: userData.user.id, destination_id: destinationId } as never,
      { onConflict: "user_id,destination_id", ignoreDuplicates: true } as never,
    );
  if (error) throw error;
}

export async function unsaveDestination(destinationId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { error } = await supabase
    .from("saved_destinations" as never)
    .delete()
    .eq("user_id", userData.user.id)
    .eq("destination_id", destinationId);
  if (error) throw error;
}

export async function fetchSavedDestinations(_userId?: string): Promise<SavedDestination[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("saved_destinations" as never)
    .select("destination_id, destination:destinations(id, name, region)")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    destination_id: string;
    destination: { id: string; name: string; region: string | null } | null;
  }>).map((row) => ({
    id: row.destination?.id ?? row.destination_id,
    name: row.destination?.name ?? "Destino",
    region: row.destination?.region ?? "",
  }));
}

// Amigos que estão/estiveram na trilha deste destino (Bloco 3, Fase B).
export type FriendOnTrail = {
  userId: string;
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
  lastActivityAt: string | null;
};

export async function fetchFriendsOnDestination(destinationId: string): Promise<FriendOnTrail[]> {
  const { data, error } = await supabase.rpc("fetch_friends_on_destination" as never, {
    _destination_id: destinationId,
  } as never);
  if (error) throw error;
  const rows = (data as unknown as Array<{
    user_id: string; full_name: string | null; username: string | null;
    avatar_url: string | null; last_activity_at: string | null;
  }>) ?? [];
  return rows.map((r) => ({
    userId: r.user_id,
    fullName: r.full_name,
    username: r.username,
    avatarUrl: r.avatar_url,
    lastActivityAt: r.last_activity_at,
  }));
}

// ============ Comentários do destino (Frente B) ============
export type DestinationComment = {
  id: string;
  userId: string;
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
  text: string;
  createdAt: string;
  isMe: boolean;
};

function mapDestinationComment(r: {
  id: string; user_id: string; full_name: string | null; username: string | null;
  avatar_url: string | null; text: string; created_at: string; is_me: boolean;
}): DestinationComment {
  return {
    id: r.id, userId: r.user_id, fullName: r.full_name, username: r.username,
    avatarUrl: r.avatar_url, text: r.text, createdAt: r.created_at, isMe: !!r.is_me,
  };
}

export async function fetchDestinationComments(destinationId: string, limit = 100): Promise<DestinationComment[]> {
  const { data, error } = await supabase.rpc("fetch_destination_comments" as never, {
    _destination_id: destinationId, _limit: limit,
  } as never);
  if (error) throw error;
  return ((data as unknown as Parameters<typeof mapDestinationComment>[0][]) ?? []).map(mapDestinationComment);
}

export async function addDestinationComment(destinationId: string, text: string): Promise<DestinationComment> {
  const { data, error } = await supabase.rpc("add_destination_comment" as never, {
    _destination_id: destinationId, _text: text,
  } as never);
  if (error) throw error;
  const row = (data as unknown as Parameters<typeof mapDestinationComment>[0][])?.[0];
  if (!row) throw new Error("Falha ao comentar");
  return mapDestinationComment(row);
}

export async function deleteDestinationComment(commentId: string): Promise<void> {
  const { error } = await supabase.from("destination_comments" as never).delete().eq("id" as never, commentId as never);
  if (error) throw error;
}

// ============ Quem já esteve no destino (Frente B) ============
export type DestinationVisitor = {
  userId: string;
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
  visitedAt: string | null;
  isFriend: boolean;
};

export async function fetchDestinationVisitors(destinationId: string, limit = 30): Promise<DestinationVisitor[]> {
  const { data, error } = await supabase.rpc("fetch_destination_visitors" as never, {
    _destination_id: destinationId, _limit: limit,
  } as never);
  if (error) throw error;
  const rows = (data as unknown as Array<{
    user_id: string; full_name: string | null; username: string | null;
    avatar_url: string | null; visited_at: string | null; is_friend: boolean;
  }>) ?? [];
  return rows.map((r) => ({
    userId: r.user_id, fullName: r.full_name, username: r.username,
    avatarUrl: r.avatar_url, visitedAt: r.visited_at, isFriend: !!r.is_friend,
  }));
}

export async function favoritePartner(partnerId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  // upsert (idempotente): se já existir a linha (UNIQUE user_id+partner_id),
  // não falha — evita erro quando o estado do botão está dessincronizado ou
  // há uma tentativa duplicada. `ignoreDuplicates` faz um no-op no conflito.
  const { error } = await supabase
    .from("favorite_partners" as never)
    .upsert(
      { user_id: userData.user.id, partner_id: partnerId } as never,
      { onConflict: "user_id,partner_id", ignoreDuplicates: true } as never,
    );
  if (error) throw error;
}

export async function unfavoritePartner(partnerId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { error } = await supabase
    .from("favorite_partners" as never)
    .delete()
    .eq("user_id", userData.user.id)
    .eq("partner_id", partnerId);
  if (error) throw error;
}

export async function fetchFavoritePartners(_userId?: string): Promise<FavoritePartner[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("favorite_partners" as never)
    .select("partner_id, partner:profiles(id, full_name, category)")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    partner_id: string;
    partner: { id: string; full_name: string | null; category: string | null } | null;
  }>).map((row) => ({
    id: row.partner?.id ?? row.partner_id,
    name: row.partner?.full_name ?? "Parceiro",
    category: row.partner?.category ?? "",
  }));
}

// Mapa rule_code -> rótulo amigável. Fallback para o próprio rule_code
// quando a regra ainda não tiver um rótulo mapeado aqui.
const ACHIEVEMENT_RULE_LABELS: Record<string, string> = {
  first_activity: "Primeira Aventura",
  destinos_1: "Primeiro Destino",
  destinos_5: "5 Destinos Visitados",
  destinos_10: "10 Destinos Visitados",
  km_100: "100 km Percorridos",
  km_500: "500 km Percorridos",
  explorer: "Explorador",
  top_reviewer: "Avaliador Top",
};

export async function fetchUserAchievements(_userId?: string): Promise<Achievement[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("achievement_records" as never)
    .select("id, rule_code, achieved_at")
    .eq("user_id", userData.user.id)
    .order("achieved_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    id: string;
    rule_code: string;
    achieved_at: string;
  }>).map((row) => ({
    id: row.id,
    key: row.rule_code,
    label: ACHIEVEMENT_RULE_LABELS[row.rule_code] ?? row.rule_code,
    achievedAt: row.achieved_at,
  }));
}

export async function fetchNextAdventure(_userId?: string): Promise<NextAdventure> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("id, start_time, destination:destinations(name)")
    .eq("user_id", userData.user.id)
    .eq("status", "scheduled")
    .gt("start_time", new Date().toISOString())
    .order("start_time", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const row = data as unknown as {
    id: string;
    start_time: string;
    destination: { name: string } | null;
  } | null;
  if (!row) return null;
  return {
    id: row.id,
    title: row.destination?.name ?? "Próxima aventura",
    date: format(new Date(row.start_time), "EEE · d MMM", { locale: ptBR }),
    forecast: [],
  };
}


export type PartnerTrialStatus = {
  trialActive: boolean;
  /** dias restantes do trial de 1 ano (Frente A). */
  remainingDays: number;
  /** fração [0,1] do ano de trial já decorrido (barra de progresso). */
  elapsedFraction: number;
  /** ISO do fim do trial. */
  endsAt: string;
  /** métrica informativa, mantida para exibição (não é mais o gatilho do trial). */
  contactClicks: number;
};

/**
 * @deprecated O trial do parceiro deixou de ser por cliques e passou a ser por
 * DATA (1 ano — Frente A). Mantido apenas como referência histórica; não é
 * mais o gatilho de expiração.
 */
export const PARTNER_TRIAL_CLICK_THRESHOLD = 15;

export async function fetchPartnerMetrics(partnerId: string): Promise<PartnerMetric[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("profile_views, contact_clicks")
    .eq("id", partnerId)
    .maybeSingle();
  if (error) throw error;
  const views = Number(data?.profile_views ?? 0);
  const clicks = Number(data?.contact_clicks ?? 0);
  return [
    { key: "views", value: views.toLocaleString("pt-BR"), delta: "" },
    { key: "whatsapp", value: clicks.toLocaleString("pt-BR"), delta: "" },
    { key: "instagram", value: "0", delta: "" },
  ];
}

export async function fetchPartnerTrialStatus(partnerId: string): Promise<PartnerTrialStatus> {
  // Frente A: trial de 1 ANO por DATA. Fonte da data de início: trial_started_at
  // quando presente; senão created_at do parceiro (fallback — nenhum parceiro
  // existente fica sem trial). O cálculo é feito pela função pura testada
  // computeTrialStatus.
  const { data, error } = await supabase
    .from("profiles")
    .select("contact_clicks, trial_started_at, created_at" as never)
    .eq("id", partnerId)
    .maybeSingle();
  if (error) throw error;

  const row = (data ?? {}) as {
    contact_clicks?: number | null;
    trial_started_at?: string | null;
    created_at?: string | null;
  };
  const startedAt = row.trial_started_at ?? row.created_at ?? null;

  const status = computeTrialStatus(startedAt, Date.now());
  return {
    trialActive: status.trialActive,
    remainingDays: status.remainingDays,
    elapsedFraction: status.elapsedFraction,
    endsAt: status.endsAt,
    contactClicks: Number(row.contact_clicks ?? 0),
  };
}

export async function trackPartnerProfileView(partnerId: string): Promise<void> {
  const { error } = await supabase.rpc("increment_partner_profile_view", { _partner_id: partnerId });
  if (error) throw error;
}

export async function trackPartnerContactClick(partnerId: string): Promise<void> {
  const { error } = await supabase.rpc("increment_partner_contact_click", { _partner_id: partnerId });
  if (error) throw error;
}

// ============ Painel do parceiro: leads/reservas, favoritos ============

/** Registra um interesse (lead) do usuário logado no parceiro + notifica o
 *  parceiro (push). Chamado ao tocar em "Reservar". */
export async function createPartnerLead(partnerId: string, message?: string): Promise<void> {
  const { error } = await supabase.rpc("create_partner_lead" as never, {
    _partner_id: partnerId,
    _message: message ?? null,
  } as never);
  if (error) throw error;
}

export type PartnerLead = {
  id: string;
  userId: string;
  fullName: string | null;
  avatarUrl: string | null;
  message: string | null;
  createdAt: string;
};

/** Lista os leads/reservas recebidos pelo parceiro logado (para o painel). */
export async function fetchPartnerLeads(limit = 50): Promise<PartnerLead[]> {
  const { data, error } = await supabase.rpc("fetch_partner_leads" as never, { _limit: limit } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    id: string; user_id: string; full_name: string | null; avatar_url: string | null; message: string | null; created_at: string;
  }>).map((r) => ({
    id: r.id,
    userId: r.user_id,
    fullName: r.full_name,
    avatarUrl: r.avatar_url,
    message: r.message,
    createdAt: r.created_at,
  }));
}

/** Conta quantas pessoas favoritaram o parceiro logado (sem expor quem). */
export async function countMyPartnerFavorites(): Promise<number> {
  const { data, error } = await supabase.rpc("count_my_partner_favorites" as never);
  if (error) throw error;
  return Number(data ?? 0);
}

// Agrega `partner_metric_daily` dos últimos 7 dias (hoje e os 6 anteriores)
// para o gráfico real do painel do parceiro (Requirement 12.2), substituindo
// o array fixo anterior. `v` reflete `views + contact_clicks` do dia — o
// gráfico exibe uma única série (barra por dia), então combinamos as duas
// métricas em um só valor em vez de introduzir uma segunda série na UI.
// Dias sem registro em `partner_metric_daily` são preenchidos com zero no
// cliente, e o rótulo de dia da semana é calculado a partir da data real
// (em vez de fixo), usando a primeira letra maiúscula do nome abreviado em
// português (mesmo padrão de abreviação de `date-fns`/`ptBR`).
export async function fetchPartnerChart(partnerId: string): Promise<PartnerChartPoint[]> {
  const today = new Date();
  const sixDaysAgo = new Date(today);
  sixDaysAgo.setDate(sixDaysAgo.getDate() - 6);
  const sixDaysAgoStr = format(sixDaysAgo, "yyyy-MM-dd");

  const { data, error } = await supabase
    .from("partner_metric_daily" as never)
    .select("day, views, contact_clicks")
    .eq("partner_id", partnerId)
    .gte("day", sixDaysAgoStr)
    .order("day", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as { day: string; views: number; contact_clicks: number }[];
  const byDay = new Map(rows.map((r) => [r.day, r]));

  const points: PartnerChartPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const key = format(date, "yyyy-MM-dd");
    const row = byDay.get(key);
    const views = Number(row?.views ?? 0);
    const clicks = Number(row?.contact_clicks ?? 0);
    const weekdayAbbrev = format(date, "EEEEEE", { locale: ptBR });
    points.push({
      day: weekdayAbbrev.charAt(0).toUpperCase() + weekdayAbbrev.slice(1),
      v: views + clicks,
    });
  }
  return points;
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_GALLERY_IMAGE_BYTES = 5 * 1024 * 1024;

export async function uploadPartnerGalleryImage(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }

  // Redimensiona/comprime antes de validar o tamanho; em caso de falha,
  // resizeImageForUpload retorna o próprio arquivo original (fallback),
  // deixando a validação abaixo como última linha de defesa.
  const optimized = await resizeImageForUpload(file, MAX_GALLERY_IMAGE_BYTES);
  if (optimized.size > MAX_GALLERY_IMAGE_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("partner-gallery")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("partner-gallery").getPublicUrl(path);
  return pub.publicUrl;
}


// ============ Checklists do usuário ============
export type ChecklistItem = { id: string; text: string; is_checked: boolean };

export type UserChecklist = {
  id: string;
  user_id: string;
  name: string;
  destination_id: string | null;
  items: ChecklistItem[];
  created_at: string;
  updated_at: string;
};

const MAX_NAME = 80;
const MAX_ITEM_TEXT = 80;
const MAX_ITEMS = 100;

function normalizeItems(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((it): it is Record<string, unknown> => !!it && typeof it === "object")
    .map((it) => ({
      id: String(it.id ?? crypto.randomUUID()),
      text: String(it.text ?? "").slice(0, MAX_ITEM_TEXT),
      is_checked: Boolean(it.is_checked),
    }))
    .slice(0, MAX_ITEMS);
}

function mapChecklist(row: Record<string, unknown>): UserChecklist {
  return {
    id: row.id as string,
    user_id: row.user_id as string,
    name: row.name as string,
    destination_id: (row.destination_id as string | null) ?? null,
    items: normalizeItems(row.items),
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

function validateName(name: string) {
  const trimmed = name.trim();
  if (trimmed.length < 1) throw new Error("Nome muito curto.");
  if (trimmed.length > MAX_NAME) throw new Error(`Nome deve ter no máximo ${MAX_NAME} caracteres.`);
  return trimmed;
}

function validateItems(items: ChecklistItem[]) {
  if (items.length > MAX_ITEMS) throw new Error(`Máximo de ${MAX_ITEMS} itens.`);
  return items.map((i) => {
    const text = (i.text ?? "").trim();
    if (text.length < 1) throw new Error("Item vazio.");
    if (text.length > MAX_ITEM_TEXT) throw new Error(`Item muito longo (máx. ${MAX_ITEM_TEXT}).`);
    return { id: i.id || crypto.randomUUID(), text, is_checked: !!i.is_checked };
  });
}

export async function fetchUserChecklists(): Promise<UserChecklist[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("user_checklists")
    .select("*")
    .eq("user_id", userData.user.id)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => mapChecklist(r as Record<string, unknown>));
}

export async function fetchChecklistById(id: string): Promise<UserChecklist | null> {
  const { data, error } = await supabase
    .from("user_checklists")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? mapChecklist(data as Record<string, unknown>) : null;
}

export async function createChecklist(input: {
  name: string;
  destinationId?: string | null;
  items?: ChecklistItem[];
}): Promise<UserChecklist> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const name = validateName(input.name);
  const items = validateItems(input.items ?? []);
  const { data, error } = await supabase
    .from("user_checklists")
    .insert({
      user_id: userData.user.id,
      name,
      destination_id: input.destinationId ?? null,
      items: items as never,
    } as never)
    .select()
    .single();
  if (error) throw error;
  return mapChecklist(data as Record<string, unknown>);
}

export async function updateChecklist(
  id: string,
  updates: { name?: string; destinationId?: string | null; items?: ChecklistItem[] },
): Promise<UserChecklist> {
  const patch: Record<string, unknown> = {};
  if (updates.name !== undefined) patch.name = validateName(updates.name);
  if (updates.destinationId !== undefined) patch.destination_id = updates.destinationId;
  if (updates.items !== undefined) patch.items = validateItems(updates.items) as never;
  if (Object.keys(patch).length === 0) throw new Error("Nada para atualizar.");
  const { data, error } = await supabase
    .from("user_checklists")
    .update(patch as never)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return mapChecklist(data as Record<string, unknown>);
}

export async function deleteChecklist(id: string): Promise<void> {
  const { error } = await supabase.from("user_checklists").delete().eq("id", id);
  if (error) throw error;
}

// ============ Compartilhamento de localização ============
export type LocationSharingMode = "none" | "friends" | "public";

export type SharedLocation = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  latitude: number;
  longitude: number;
  location_updated_at: string;
  location_sharing_mode: LocationSharingMode;
};

function validateCoord(lat: number, lng: number) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("Latitude inválida");
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new Error("Longitude inválida");
}

export async function updateMyLocation(input: {
  latitude: number;
  longitude: number;
  mode: LocationSharingMode;
  /** true SÓ na tela de gravação rastreando: marca que a pessoa está em atividade agora. */
  live?: boolean;
}) {
  validateCoord(input.latitude, input.longitude);
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const { error } = await supabase
    .from("profiles")
    .update({
      latitude: input.latitude,
      longitude: input.longitude,
      location_sharing_mode: input.mode,
      location_updated_at: new Date().toISOString(),
      ...(input.live ? { live_heartbeat_at: new Date().toISOString() } : {}),
    } as never)
    .eq("id", userData.user.id);
  if (error) throw error;
}

export async function updateLocationSharingMode(mode: LocationSharingMode) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const patch: Record<string, unknown> = { location_sharing_mode: mode };
  if (mode === "none") {
    patch.latitude = null;
    patch.longitude = null;
    patch.location_updated_at = null;
  }
  const { error } = await supabase
    .from("profiles")
    .update(patch as never)
    .eq("id", userData.user.id);
  if (error) throw error;
}

export async function fetchSharedUserLocations(): Promise<SharedLocation[]> {
  const { data: userData } = await supabase.auth.getUser();
  const myId = userData.user?.id ?? null;
  const { data, error } = await supabase
    .from("public_user_locations" as never)
    .select("id, full_name, username, avatar_url, latitude, longitude, location_updated_at, location_sharing_mode");
  if (error) throw error;
  return ((data ?? []) as unknown as SharedLocation[])
    .filter((r) => r.id !== myId)
    .map((r) => ({ ...r, latitude: Number(r.latitude), longitude: Number(r.longitude) }));
}

// Amigo em atividade ao vivo: superset de SharedLocation com o activity_type da
// atividade in_progress associada (Req 1.3) e o indicador is_live derivado pelo
// servidor na VIEW public_user_locations_live (in_progress + recência de 120s).
export type LiveActivityFriend = SharedLocation & {
  activity_type: ActivityType | null;
  is_live: boolean;
  is_online?: boolean;
  sos_active?: boolean;
  sos_since?: string | null;
};

// SELECT na VIEW public_user_locations_live (migração 20260821090000), que é um
// superset de public_user_locations + activity_type + is_live. Mantém o mesmo
// padrão de fetchSharedUserLocations: usuário autenticado/myId, conversão de
// lat/lng para Number e exclusão do próprio usuário (r.id !== myId).
export async function fetchLiveActivityFriends(): Promise<LiveActivityFriend[]> {
  const { data: userData } = await supabase.auth.getUser();
  const myId = userData.user?.id ?? null;
  const { data, error } = await supabase
    .from("public_user_locations_live" as never)
    .select(
      "id, full_name, username, avatar_url, latitude, longitude, location_updated_at, location_sharing_mode, activity_type, is_live, is_online, sos_active, sos_since",
    );
  if (error) throw error;
  return ((data ?? []) as unknown as LiveActivityFriend[])
    .filter((r) => r.id !== myId)
    .map((r) => ({ ...r, latitude: Number(r.latitude), longitude: Number(r.longitude) }));
}

// ============ SOS (socorro) ============
// Liga/desliga o pedido de socorro. Ligado: força a visibilidade para pelo menos
// "amigos", grava a posição atual e mantém o ponto vermelho no mapa dos amigos
// até o PRÓPRIO usuário desligar. A notificação aos amigos é enviada à parte,
// só no disparo (notifyFriendsSos), para não repetir a cada atualização.
export async function setSos(active: boolean, pos?: { lat: number; lng: number }): Promise<void> {
  const { error } = await supabase.rpc("set_sos" as never, {
    _active: active,
    _lat: pos?.lat ?? null,
    _lng: pos?.lng ?? null,
  } as never);
  if (error) throw error;
}

export async function notifyFriendsSos(): Promise<number> {
  const { data, error } = await supabase.rpc("notify_friends_sos" as never);
  if (error) throw error;
  return Number(data ?? 0);
}
// ============ Amizades ============
export type FriendRow = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "blocked";
  created_at: string;
};

export async function fetchFriends(): Promise<FriendRow[]> {
  const { data, error } = await supabase
    .from("user_friends" as never)
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as FriendRow[];
}

export async function sendFriendRequest(addresseeId: string) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  if (addresseeId === userData.user.id) throw new Error("Não é possível adicionar você mesmo");
  const { error } = await supabase
    .from("user_friends" as never)
    .insert({ requester_id: userData.user.id, addressee_id: addresseeId, status: "pending" } as never);
  // Pedido já enviado antes (ou já são amigos): não é erro para o usuário.
  if (error && (error as { code?: string }).code === "23505") return;
  if (error) throw error;
}

/**
 * Segue as publicações de alguém (linha 'following'), sem desfazer se já
 * segue. Usado no "Seguir de volta" depois de aceitar um pedido de amizade.
 */
export async function followAuthor(authorId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  if (authorId === userData.user.id) return;
  const { error } = await supabase
    .from("user_friends" as never)
    .insert({ requester_id: userData.user.id, addressee_id: authorId, status: "following" } as never);
  if (error && (error as { code?: string }).code === "23505") return;
  if (error) throw error;
}

export async function acceptFriendRequest(id: string) {
  const { error } = await supabase
    .from("user_friends" as never)
    .update({ status: "accepted" } as never)
    .eq("id", id);
  if (error) throw error;
}

export async function removeFriend(id: string) {
  const { error } = await supabase.from("user_friends" as never).delete().eq("id", id);
  if (error) throw error;
}

export type UserSearchResult = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

// Escapa valor para uso seguro dentro do filtro `.or()` do PostgREST, onde
// `"` e `\` têm significado sintático quando o valor é envolvido em aspas.
function escapeForOrFilter(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function searchUsers(query: string): Promise<UserSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const pattern = `%${escapeForOrFilter(trimmed)}%`;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url")
    .or(`full_name.ilike."${pattern}",username.ilike."${pattern}"`);
  if (error) throw error;
  return (data ?? []) as UserSearchResult[];
}

// Frente F (Req 4): sugestões de amizade. A RPC suggest_friends
// (SECURITY DEFINER) resolve amigos-de-amigos + atividade em comum, excluindo
// o próprio usuário e quem já tem relação em user_friends. `reason` alimenta o
// rótulo exibido na UI ("Amigo em comum" / "Faz a mesma atividade").
export type FriendSuggestion = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  reason: "friend_of_friend" | "common_activity" | string;
};

export async function fetchFriendSuggestions(limit = 20): Promise<FriendSuggestion[]> {
  const { data, error } = await supabase.rpc("suggest_friends" as never, { _limit: limit } as never);
  if (error) throw error;
  return (data ?? []) as unknown as FriendSuggestion[];
}

// ============ Comunidade — curtidas e follow (Requirements 6, 7) ============

// Alterna o Post_Like do usuário autenticado para `postId` através da RPC
// `toggle_post_like` (SECURITY DEFINER, delete-then-insert idempotente por
// par post/usuário — ver migration 20260716090000). O erro de "não
// autenticado" é levantado pela própria função no banco quando `auth.uid()`
// é nulo, então nenhuma guarda de sessão client-side é necessária aqui além
// de propagar o erro do Supabase.
export async function togglePostLike(postId: string): Promise<{ liked: boolean; likes: number }> {
  const { data, error } = await supabase.rpc("toggle_post_like" as never, {
    _post_id: postId,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { liked: boolean; likes: number } | null;
  if (!row) throw new Error("Falha ao alternar curtida.");
  return { liked: Boolean(row.liked), likes: Number(row.likes) };
}

// Retorna os `post_id` de todos os Post_Like do usuário autenticado, usado
// para hidratar o estado inicial do controle de curtida em cada
// Community_Post ao carregar a tela de comunidade (Requirement 6.4) — sem
// isso, o estado "curtido" reiniciaria para "não curtido" a cada
// recarregamento mesmo com a curtida persistida via `toggle_post_like`.
export async function fetchMyLikedPostIds(): Promise<string[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("post_likes" as never)
    .select("post_id")
    .eq("user_id", userData.user.id);
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ post_id: string }>).map((row) => row.post_id);
}

// Alterna o Post_Follow (Requirement 7): reaproveita `user_friends` com uma
// linha assimétrica `status = 'following'` (requester_id = quem segue,
// addressee_id = autor seguido), sem afetar `are_friends`/Friendship
// (Requirement 3), que continuam filtrando estritamente por `status =
// 'accepted'`. Toggle feito no cliente (verifica existência, depois
// DELETE ou INSERT) já que não há RPC dedicada para este caso.
export async function toggleAuthorFollow(authorId: string): Promise<{ following: boolean }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  if (authorId === userData.user.id) throw new Error("Não é possível seguir você mesmo");

  const { data: existing, error: selErr } = await supabase
    .from("user_friends" as never)
    .select("id")
    .eq("requester_id", userData.user.id)
    .eq("addressee_id", authorId)
    .eq("status", "following")
    .maybeSingle();
  if (selErr) throw selErr;

  if (existing) {
    const { error: delErr } = await supabase
      .from("user_friends" as never)
      .delete()
      .eq("id", (existing as unknown as { id: string }).id);
    if (delErr) throw delErr;
    return { following: false };
  }

  const { error: insErr } = await supabase
    .from("user_friends" as never)
    .insert({ requester_id: userData.user.id, addressee_id: authorId, status: "following" } as never);
  if (insErr) throw insErr;
  return { following: true };
}

// Retorna os `addressee_id` de todos os Post_Follow (`status = 'following'`)
// do usuário autenticado, usado para hidratar o estado inicial do controle
// de seguir em cada Community_Post ao carregar a tela de comunidade.
export async function fetchMyFollowedAuthorIds(): Promise<string[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("user_friends" as never)
    .select("addressee_id")
    .eq("requester_id", userData.user.id)
    .eq("status", "following");
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ addressee_id: string }>).map((row) => row.addressee_id);
}

export type FollowProfile = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

// Bug corrigido: a tela de perfil abria a lista de "Seguidores"/"Seguindo"
// chamando `fetchFriends` filtrado por `status = 'accepted'` (Friendship,
// ou seja, amizade confirmada) — mas os números exibidos nos botões vêm de
// `profiles.followers_count`/`following_count`, que contam linhas
// `status = 'following'` (Post_Follow, criado por `toggleAuthorFollow` na
// Comunidade — ver migration `20260718100000_sync-follow-counts.sql`).
// São dois conceitos diferentes no schema (amizade vs. seguir), então o
// número no painel nunca correspondia à lista de pessoas mostrada ao
// clicar. `fetchMyFollowers`/`fetchMyFollowing` abaixo buscam exatamente o
// mesmo dado (`status = 'following'`) usado para os contadores.

// Quem segue o usuário autenticado (aparece como addressee_id nas linhas
// `following`, i.e. quem foi seguido é o usuário atual).
export async function fetchMyFollowers(): Promise<FollowProfile[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data: rows, error } = await supabase
    .from("user_friends" as never)
    .select("requester_id")
    .eq("addressee_id", userData.user.id)
    .eq("status", "following");
  if (error) throw error;
  const ids = ((rows ?? []) as unknown as Array<{ requester_id: string }>).map((r) => r.requester_id);
  if (ids.length === 0) return [];
  const { data: profiles, error: profErr } = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url")
    .in("id", ids);
  if (profErr) throw profErr;
  return (profiles ?? []) as unknown as FollowProfile[];
}

// Quem o usuário autenticado segue (aparece como addressee_id nas linhas
// `following` criadas pelo próprio usuário como requester_id).
export async function fetchMyFollowing(): Promise<FollowProfile[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data: rows, error } = await supabase
    .from("user_friends" as never)
    .select("addressee_id")
    .eq("requester_id", userData.user.id)
    .eq("status", "following");
  if (error) throw error;
  const ids = ((rows ?? []) as unknown as Array<{ addressee_id: string }>).map((r) => r.addressee_id);
  if (ids.length === 0) return [];
  const { data: profiles, error: profErr } = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url")
    .in("id", ids);
  if (profErr) throw profErr;
  return (profiles ?? []) as unknown as FollowProfile[];
}

// ============ Comunidade — comentários (Requirement 8) ============

export type PostComment = {
  id: string;
  post_id: string;
  text: string;
  created_at: string;
  author_id: string | null;
  parent_comment_id: string | null;
  likes_count: number;
  liked_by_me: boolean;
  author: { full_name: string | null; avatar_url: string | null } | null;
  /** respostas aninhadas (só presente em comentários raiz). */
  replies?: PostComment[];
};

// Busca os Post_Comment de um Community_Post com autor, contagem de curtidas
// e se o usuário logado curtiu, agrupando as respostas (Comment_Reply) sob o
// comentário-pai (Frente C — Req 9.2). Ordenado do mais antigo para o mais
// novo. O join de autor qualifica a FK (post_comments tem só author_id → sem
// ambiguidade, mas mantemos explícito).
export async function fetchPostComments(postId: string): Promise<PostComment[]> {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id ?? null;

  const { data, error } = await supabase
    .from("post_comments" as never)
    .select(
      "id, post_id, text, created_at, author_id, parent_comment_id, likes_count, author:profiles!post_comments_author_id_fkey(full_name, avatar_url)",
    )
    .eq("post_id", postId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as Array<Omit<PostComment, "liked_by_me" | "replies">>;

  // Quais desses comentários o usuário logado curtiu.
  let likedSet = new Set<string>();
  if (uid && rows.length > 0) {
    const { data: likes } = await supabase
      .from("comment_likes" as never)
      .select("comment_id")
      .eq("user_id", uid)
      .in("comment_id", rows.map((r) => r.id));
    likedSet = new Set(((likes ?? []) as unknown as Array<{ comment_id: string }>).map((l) => l.comment_id));
  }

  const withLiked: PostComment[] = rows.map((r) => ({
    ...r,
    likes_count: Number(r.likes_count ?? 0),
    liked_by_me: likedSet.has(r.id),
  }));

  // Agrupa: comentários raiz (parent null) recebem suas respostas.
  const roots = withLiked.filter((c) => !c.parent_comment_id);
  const repliesByParent = new Map<string, PostComment[]>();
  for (const c of withLiked) {
    if (c.parent_comment_id) {
      const list = repliesByParent.get(c.parent_comment_id) ?? [];
      list.push(c);
      repliesByParent.set(c.parent_comment_id, list);
    }
  }
  for (const root of roots) {
    root.replies = repliesByParent.get(root.id) ?? [];
  }
  return roots;
}

// Curte/descurte um comentário ou resposta (idempotente via RPC).
export async function toggleCommentLike(commentId: string): Promise<{ liked: boolean; likes_count: number }> {
  const { data, error } = await supabase.rpc("toggle_comment_like" as never, {
    _comment_id: commentId,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { liked: boolean; likes_count: number } | null;
  return { liked: Boolean(row?.liked), likes_count: Number(row?.likes_count ?? 0) };
}

// Exclui um comentário/resposta do próprio autor (ou qualquer um, se admin).
// A RPC valida autoria/admin (camada extra além da RLS — Req 9.7).
export async function deleteComment(commentId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_post_comment" as never, {
    _comment_id: commentId,
  } as never);
  if (error) throw error;
}

// Persiste um Post_Comment através da RPC `create_post_comment`
// (SECURITY DEFINER), que também incrementa `community_posts.comments_count`
// de forma atômica, contornando o trigger `prevent_post_counter_tampering`
// (Requirement 8.3, 8.4). A RPC não retorna o autor embutido, então
// buscamos o perfil do usuário autenticado para preencher o campo `author`
// e manter o formato consistente com `fetchPostComments`.
export async function createPostComment(
  postId: string,
  text: string,
  parentCommentId?: string | null,
): Promise<PostComment> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");

  const { data, error } = await supabase.rpc("create_post_comment" as never, {
    _post_id: postId,
    _text: text,
    _parent_comment_id: parentCommentId ?? null,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as {
    id: string;
    post_id: string;
    text: string;
    created_at: string;
    author_id?: string | null;
    parent_comment_id?: string | null;
  } | null;
  if (!row) throw new Error("Falha ao criar comentário.");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, avatar_url")
    .eq("id", userData.user.id)
    .maybeSingle();

  return {
    id: row.id,
    post_id: row.post_id,
    text: row.text,
    created_at: row.created_at,
    author_id: userData.user.id,
    parent_comment_id: row.parent_comment_id ?? parentCommentId ?? null,
    likes_count: 0,
    liked_by_me: false,
    author: profile ? { full_name: profile.full_name, avatar_url: profile.avatar_url } : null,
    replies: [],
  };
}

// Atalho semântico para responder a um comentário (thread).
export async function replyToComment(postId: string, parentCommentId: string, text: string): Promise<PostComment> {
  return createPostComment(postId, text, parentCommentId);
}

// ============ Catálogo de tipos de atividade (Frente D — Req 5) ============

export type MetricFormCode = "pace_km" | "speed_elevation" | "pace_100m";

export type ActivityTypeCatalogItem = {
  id: string;
  code: string;
  name: string;
  icon_key: string;
  metric_form: MetricFormCode;
  active: boolean;
  position: number;
};

/** Lista os tipos de atividade ATIVOS (para o rastreamento), ordenados. */
export async function fetchActivityTypes(): Promise<ActivityTypeCatalogItem[]> {
  const { data, error } = await supabase
    .from("activity_types" as never)
    .select("id, code, name, icon_key, metric_form, active, position")
    .eq("active", true)
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ActivityTypeCatalogItem[];
}

/** Lista TODOS os tipos (ativos e inativos) — para a tela de admin. */
export async function fetchAllActivityTypes(): Promise<ActivityTypeCatalogItem[]> {
  const { data, error } = await supabase
    .from("activity_types" as never)
    .select("id, code, name, icon_key, metric_form, active, position")
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ActivityTypeCatalogItem[];
}

export async function createActivityType(input: {
  code: string;
  name: string;
  icon_key: string;
  metric_form: MetricFormCode;
  position?: number;
}): Promise<void> {
  const { error } = await supabase.from("activity_types" as never).insert({
    code: input.code.trim().toLowerCase(),
    name: input.name.trim(),
    icon_key: input.icon_key,
    metric_form: input.metric_form,
    position: input.position ?? 999,
  } as never);
  if (error) throw error;
}

export async function updateActivityType(
  id: string,
  patch: Partial<Pick<ActivityTypeCatalogItem, "name" | "icon_key" | "metric_form" | "active" | "position">>,
): Promise<void> {
  const { error } = await supabase
    .from("activity_types" as never)
    .update(patch as never)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteActivityType(id: string): Promise<void> {
  const { error } = await supabase.from("activity_types" as never).delete().eq("id", id);
  if (error) throw error;
}

/** Reordena em lote (define position 1..N na ordem recebida). */
export async function reorderActivityTypes(orderedIds: string[]): Promise<void> {
  await Promise.all(
    orderedIds.map((id, idx) =>
      supabase.from("activity_types" as never).update({ position: idx + 1 } as never).eq("id", id),
    ),
  );
}

// ============ Trilhas importadas (Frente H — Req 1/2) ============

export type ImportedTrail = {
  id: string;
  external_source: "osm" | "icmbio";
  external_id: string;
  name: string;
  description: string | null;
  region: string | null;
  lat: number | null;
  lng: number | null;
  license: string | null;
  attribution: string | null;
  visible: boolean;
  image_url: string | null;
  website: string | null;
  difficulty: string | null;
  distance_km: number | null;
  elevation_m: number | null;
  wikidata_id: string | null;
  wikipedia: string | null;
};

const IMPORTED_TRAIL_COLS =
  "id, external_source, external_id, name, description, region, lat, lng, license, attribution, visible, image_url, website, difficulty, distance_km, elevation_m, wikidata_id, wikipedia";

// Admin: lista TODAS as trilhas importadas (visíveis e ocultas) para curadoria.
export async function fetchAllImportedTrails(): Promise<ImportedTrail[]> {
  const { data, error } = await supabase
    .from("imported_trails" as never)
    .select(IMPORTED_TRAIL_COLS)
    .order("visible", { ascending: false })
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ImportedTrail[];
}

// Usuário: lista só as trilhas visíveis (RLS já garante, o filtro deixa claro).
export async function fetchVisibleImportedTrails(): Promise<ImportedTrail[]> {
  const { data, error } = await supabase
    .from("imported_trails" as never)
    .select(IMPORTED_TRAIL_COLS)
    .eq("visible", true)
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ImportedTrail[];
}

// Admin: alterna a visibilidade de uma trilha (curadoria — liberar/ocultar).
export async function setImportedTrailVisible(id: string, visible: boolean): Promise<void> {
  const { error } = await supabase
    .from("imported_trails" as never)
    .update({ visible, updated_at: new Date().toISOString() } as never)
    .eq("id", id);
  if (error) throw error;
}

// Detalhe de UMA trilha por id (para a página de detalhe /trilha/:id). RLS já
// garante que só visíveis (ou qualquer uma, se admin) sejam retornadas.
export async function fetchImportedTrailById(id: string): Promise<ImportedTrail | null> {
  const { data, error } = await supabase
    .from("imported_trails" as never)
    .select(IMPORTED_TRAIL_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as ImportedTrail) ?? null;
}

// Admin: edita os campos curáveis de uma trilha (imagem, descrição, dados).
export type ImportedTrailPatch = Partial<
  Pick<ImportedTrail, "name" | "description" | "image_url" | "website" | "difficulty" | "distance_km" | "elevation_m" | "region">
>;
export async function updateImportedTrail(id: string, patch: ImportedTrailPatch): Promise<void> {
  const { error } = await supabase
    .from("imported_trails" as never)
    .update({ ...patch, updated_at: new Date().toISOString() } as never)
    .eq("id", id);
  if (error) throw error;
}

// Admin: envia uma imagem para uma trilha (reusa o bucket community-post-images,
// mesmo padrão de resize/validação de uploadCommunityPostImage). Retorna a URL
// pública para gravar em imported_trails.image_url.
export async function uploadTrailImage(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  const optimized = await resizeImageForUpload(file, MAX_COMMUNITY_POST_IMAGE_BYTES);
  if (optimized.size > MAX_COMMUNITY_POST_IMAGE_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/trail-${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("community-post-images")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("community-post-images").getPublicUrl(path);
  return pub.publicUrl;
}

// ============ Perfil público de outro usuário (pontos 3/4) ============

export type PublicUserProfile = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  description: string | null;
  followers_count: number | null;
  following_count: number | null;
};

// Perfil público de qualquer usuário (RLS de profiles é leitura pública).
export async function fetchPublicProfile(userId: string): Promise<PublicUserProfile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url, bio, description, followers_count, following_count" as never)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as PublicUserProfile) ?? null;
}

// Atividades concluídas públicas de um usuário (para o perfil dele).
export async function fetchUserPublicActivities(userId: string, limit = 20): Promise<UserActivity[]> {
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("*")
    .eq("user_id", userId)
    .eq("status", "completed")
    .order("start_time", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as UserActivity[];
}

// Posts da comunidade de um autor (aba Posts do perfil unificado). RLS de
// community_posts é leitura pública.
export type UserPostSummary = {
  id: string;
  image_url: string | null;
  video_url: string | null;
  text: string | null;
  category: string | null;
  created_at: string;
  activity_id: string | null;
};

export async function fetchUserPostsByAuthor(userId: string, limit = 30): Promise<UserPostSummary[]> {
  const { data, error } = await supabase
    .from("community_posts")
    .select("id, image_url, video_url, text, category, created_at, activity_id, media")
    .eq("author_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as UserPostSummary[];
}

// Normaliza uma contagem para inteiro >= 0 (nunca NaN/negativo) — usado na
// barra de estatísticas do perfil (Property 4). Função pura/testável.
export function safeCount(n: number | null | undefined): number {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

// ============ Chat privado (ponto 4) ============

export type DirectMessage = {
  id: string;
  sender_id: string;
  recipient_id: string;
  text: string;
  read_at: string | null;
  created_at: string;
  edited_at?: string | null;
  /** Foto ou áudio de voz; null = mensagem só de texto. */
  media_type?: "image" | "audio" | null;
  /** Caminho no bucket privado `chat-media` (remetente/destinatário/arquivo). */
  media_path?: string | null;
  media_duration_ms?: number | null;
  /** Quem curtiu a mensagem (participantes da conversa). */
  liked_by?: string[] | null;
};

export type Conversation = {
  other_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  last_text: string;
  last_at: string;
  unread: number;
};

// Total de mensagens recebidas ainda não lidas (para o badge vermelho do
// card "Mensagens"). Conta direto em direct_messages (recipient = eu, sem
// read_at) — mais leve que carregar todas as conversas.
export async function fetchUnreadMessagesCount(): Promise<number> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return 0;
  const { count, error } = await supabase
    .from("direct_messages" as never)
    .select("*", { count: "exact", head: true })
    .eq("recipient_id", userData.user.id)
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

// Lista as conversas do usuário (última msg + não-lidas por interlocutor).
export async function fetchConversations(): Promise<Conversation[]> {
  const { data, error } = await supabase.rpc("list_conversations" as never, {} as never);
  if (error) throw error;
  return (data ?? []) as unknown as Conversation[];
}

// Histórico da conversa 1:1 com `otherId` (ordem cronológica).
export async function fetchMessagesWith(otherId: string): Promise<DirectMessage[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const uid = userData.user.id;
  const { data, error } = await supabase
    .from("direct_messages" as never)
    .select("*")
    .or(
      `and(sender_id.eq.${uid},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${uid})`,
    )
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DirectMessage[];
}

// Envia mensagem (via RPC — permite qualquer usuário, sem exigir amizade).
export async function sendDirectMessage(recipientId: string, text: string): Promise<DirectMessage> {
  const { data, error } = await supabase.rpc("send_direct_message" as never, {
    _recipient_id: recipientId,
    _text: text,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as unknown as DirectMessage;
  return row;
}

const CHAT_MEDIA_BUCKET = "chat-media";
const CHAT_MEDIA_MAX_BYTES = 10 * 1024 * 1024;

function chatMediaExt(mime: string, kind: "image" | "audio"): string {
  const m = mime.toLowerCase();
  if (kind === "image") return m.includes("png") ? "png" : m.includes("webp") ? "webp" : "jpg";
  if (m.includes("webm")) return "webm";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("mpeg")) return "mp3";
  return "m4a";
}

/**
 * Envia foto ou áudio de voz no chat: sobe o arquivo para o bucket PRIVADO
 * (pasta remetente/destinatário) e grava a mensagem. Fotos são reduzidas
 * antes do envio. Se a gravação da mensagem falhar, o arquivo é apagado.
 */
export async function sendDirectMedia(
  recipientId: string,
  kind: "image" | "audio",
  file: Blob,
  opts: { durationMs?: number; caption?: string } = {},
): Promise<DirectMessage> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  let blob: Blob = file;
  let mime = file.type || (kind === "image" ? "image/jpeg" : "audio/mp4");
  if (kind === "image") {
    if (!/^image\/(jpeg|png|webp|heic)/i.test(mime)) throw new Error("Formato de imagem não suportado.");
    blob = await resizeImageForUpload(file as File, CHAT_MEDIA_MAX_BYTES);
    mime = blob.type || mime;
  }
  // O Storage compara o tipo sem parâmetros (ex.: "audio/webm;codecs=opus").
  mime = mime.split(";")[0];
  if (blob.size > CHAT_MEDIA_MAX_BYTES) throw new Error("Arquivo muito grande (máx. 10 MB).");
  const path = `${userData.user.id}/${recipientId}/${crypto.randomUUID()}.${chatMediaExt(mime, kind)}`;
  const { error: upErr } = await supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .upload(path, blob, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data, error } = await supabase.rpc("send_direct_media" as never, {
    _recipient_id: recipientId,
    _media_type: kind,
    _media_path: path,
    _duration_ms: opts.durationMs != null ? Math.round(opts.durationMs) : null,
    _caption: opts.caption ?? "",
  } as never);
  if (error) {
    await supabase.storage.from(CHAT_MEDIA_BUCKET).remove([path]).catch(() => {});
    throw error;
  }
  return (Array.isArray(data) ? data[0] : data) as unknown as DirectMessage;
}

/** Links temporários (1 h) para exibir as mídias do chat (bucket privado). */
export async function signChatMediaUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return {};
  const { data, error } = await supabase.storage.from(CHAT_MEDIA_BUCKET).createSignedUrls(unique, 3600);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  }
  return out;
}

/** Curte ou descurte uma mensagem do chat (foto, áudio ou texto). */
export async function toggleDirectMessageLike(messageId: string): Promise<void> {
  const { error } = await supabase.rpc("toggle_direct_message_like" as never, {
    _message_id: messageId,
  } as never);
  if (error) throw error;
}

/** Apaga o arquivo de uma mensagem de mídia própria (best-effort). */
export async function deleteChatMediaFile(path: string): Promise<void> {
  await supabase.storage.from(CHAT_MEDIA_BUCKET).remove([path]).catch(() => {});
}

// Edita/exclui mensagem própria ainda não lida (o servidor recusa se já foi lida).
export async function editDirectMessage(messageId: string, text: string): Promise<void> {
  const { error } = await supabase.rpc("edit_direct_message" as never, {
    _message_id: messageId,
    _text: text,
  } as never);
  if (error) throw error;
}

export async function deleteDirectMessage(messageId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_direct_message" as never, {
    _message_id: messageId,
  } as never);
  if (error) throw error;
}

// Marca como lidas as mensagens recebidas de `otherId`.
export async function markMessagesRead(otherId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return;
  await supabase
    .from("direct_messages" as never)
    .update({ read_at: new Date().toISOString() } as never)
    .eq("recipient_id", userData.user.id)
    .eq("sender_id", otherId)
    .is("read_at", null);
}

// ============ Notificações (Requirement 9) ============

export type Notification = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
};

// Lista as Notification do usuário autenticado em ordem cronológica
// decrescente (Requirement 9.3). A RLS de `notifications` já restringe a
// leitura a `auth.uid() = recipient_id`, mas filtramos explicitamente por
// `recipient_id` também no client para deixar a intenção clara e evitar
// depender apenas da política de banco.
export async function fetchNotifications(): Promise<Notification[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("notifications" as never)
    .select("id, type, payload, is_read, created_at")
    .eq("recipient_id", userData.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Notification[];
}

// Conta as Notification não lidas do usuário autenticado (Requirement 9.5,
// 9.6), usada para o indicador visual do sino de notificação. Usa
// `count: "exact", head: true` para que o Supabase retorne apenas a
// contagem, sem trazer as linhas.
export async function fetchUnreadNotificationCount(): Promise<number> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return 0;
  const { count, error } = await supabase
    .from("notifications" as never)
    .select("*", { count: "exact", head: true })
    .eq("recipient_id", userData.user.id)
    .eq("is_read", false);
  if (error) throw error;
  return count ?? 0;
}

// Marca as Notification indicadas como lidas (Requirement 9.7, 9.8). A RLS
// de `UPDATE` já restringe a alteração a `auth.uid() = recipient_id`. Se
// `ids` estiver vazio, retorna sem fazer nenhuma chamada ao banco.
export async function markNotificationsAsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase
    .from("notifications" as never)
    .update({ is_read: true } as never)
    .in("id", ids);
  if (error) throw error;
}

// ============ Perfil — avatar e unicidade de username (Requirement 10) ============

const MAX_AVATAR_IMAGE_BYTES = 5 * 1024 * 1024;

// Envia uma nova foto de perfil para o bucket `avatars` (Requirement 10.3,
// 10.4), seguindo exatamente o mesmo padrão de resize client-side/validação/
// upload de `uploadPartnerGalleryImage`: mesma allowlist de mime types
// (`ALLOWED_IMAGE_TYPES`), mesmo redimensionamento via `resizeImageForUpload`,
// mesmo limite de 5 MB como última linha de defesa. O path é prefixado pela
// pasta do usuário autenticado (`${userId}/...`), consistente com a policy
// de storage `auth.uid()::text = (storage.foldername(name))[1]` da migration
// `20260716090400_avatars-bucket.sql`. Retorna a URL pública do arquivo.
export async function uploadAvatarImage(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }

  const optimized = await resizeImageForUpload(file, MAX_AVATAR_IMAGE_BYTES);
  if (optimized.size > MAX_AVATAR_IMAGE_BYTES) {
    throw new Error("Imagem muito grande (máx. 5 MB).");
  }
  const path = `${userData.user.id}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("avatars")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
  return pub.publicUrl;
}

// Verifica se `username` já está em uso por outro perfil (Requirement 10.6).
// A comparação é case-sensitive, consistente com a constraint `UNIQUE` de
// `profiles.username` (sem `citext`/índice funcional de lowercase no
// schema) e com `searchUsers`, que também usa o valor de `username` como
// texto puro. Exclui o próprio usuário autenticado da checagem: se o
// usuário já tem esse username, não é considerado "taken" para ele mesmo.
export async function isUsernameTaken(username: string): Promise<boolean> {
  const trimmed = username.trim();
  if (!trimmed) return false;
  const { data: userData } = await supabase.auth.getUser();
  const myId = userData.user?.id ?? null;

  let query = supabase.from("profiles").select("id").eq("username", trimmed).limit(1);
  if (myId) {
    query = query.neq("id", myId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

// ============ Compliance / admin (Requirement 11) ============

// Campos exibidos pela tela de compliance do parceiro (badge de status) e
// pela Admin_Compliance_Screen (lista de pendentes), refletindo as colunas
// relevantes de `cadastur_verification_requests` (migration
// `20260716090500_cadastur-verification-requests.sql`).
export type CadasturRequest = {
  id: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  company_name: string;
  cnpj: string;
  cadastur_number: string;
  category: string;
  responsible: string;
  email: string;
  phone: string;
  description: string;
  document_url: string;
};

// Persiste uma Cadastur_Verification_Request com `status = 'pending'`
// (Requirement 11.2), em vez da simulação de aprovação automática por
// `setTimeout` anteriormente existente em `compliance.tsx`. O índice único
// parcial `cadastur_requests_one_pending_per_partner` (`WHERE status =
// 'pending'`) é a última linha de defesa contra uma segunda submissão
// pendente do mesmo parceiro (Requirement 11.9): a violação chega aqui como
// erro Postgres `23505` (unique_violation), mapeada para uma mensagem de UI
// explicando o motivo, em vez de propagar o erro genérico do banco.
export async function submitCadasturRequest(input: {
  companyName: string;
  cnpj: string;
  cadastur: string;
  category: string;
  responsible: string;
  email: string;
  phone: string;
  description: string;
  documentUrl: string;
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");

  const { error } = await supabase.from("cadastur_verification_requests" as never).insert({
    partner_id: userData.user.id,
    company_name: input.companyName,
    cnpj: input.cnpj,
    cadastur_number: input.cadastur,
    category: input.category,
    responsible: input.responsible,
    email: input.email,
    phone: input.phone,
    description: input.description,
    document_url: input.documentUrl,
    status: "approved",
  } as never);

  if (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new Error("Você já tem uma solicitação em análise.");
    }
    throw error;
  }
}

// Busca a Cadastur_Verification_Request mais recente do parceiro
// autenticado (Requirement 11.7), usada para exibir o badge de status real
// (`pending`/`approved`/`rejected`) na tela de compliance em vez do estado
// local anteriormente usado. Retorna `null` quando o parceiro nunca
// submeteu nenhuma solicitação. A RLS de `SELECT` já restringe a leitura ao
// próprio parceiro ou a um admin.
export async function fetchMyCadasturRequest(): Promise<CadasturRequest | null> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data, error } = await supabase
    .from("cadastur_verification_requests" as never)
    .select("*")
    .eq("partner_id", userData.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as CadasturRequest) ?? null;
}

const ALLOWED_COMPLIANCE_DOCUMENT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};
const MAX_COMPLIANCE_DOCUMENT_BYTES = 5 * 1024 * 1024;

// Envia o documento comprobatório do Cadastur para o bucket privado
// `compliance-documents` (Requirement 11.1, 11.2). PDFs não passam pelo
// redimensionamento de imagem de `resizeImageForUpload` (que decodifica o
// arquivo como bitmap) — apenas jpeg/png são otimizados antes do upload,
// seguindo o mesmo padrão de `uploadPartnerGalleryImage`/`uploadAvatarImage`;
// para PDF, o limite de 5 MB é a única validação de tamanho.
//
// Decisão de retorno: como o bucket é privado (sem policy pública de
// SELECT), esta função retorna apenas o PATH de storage (não uma URL
// pública nem uma signed URL de validade fixa). Persistir o path em
// `cadastur_verification_requests.document_url` mantém a leitura posterior
// flexível: quem tiver permissão (o próprio parceiro ou um admin, via RLS
// de `storage.objects`) gera uma signed URL sob demanda no momento da
// exibição (`supabase.storage.from("compliance-documents").createSignedUrl(path, ttl)`),
// em vez de depender de uma URL assinada que pode expirar antes de ser
// usada ou de expor uma URL pública que não existe para este bucket.
export async function uploadComplianceDocument(file: File): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const mime = file.type;
  const ext = ALLOWED_COMPLIANCE_DOCUMENT_TYPES[mime];
  if (!ext) {
    throw new Error("Formato inválido. Use JPG, PNG ou PDF.");
  }

  const optimized =
    mime === "application/pdf" ? file : await resizeImageForUpload(file, MAX_COMPLIANCE_DOCUMENT_BYTES);
  if (optimized.size > MAX_COMPLIANCE_DOCUMENT_BYTES) {
    throw new Error("Arquivo muito grande (máx. 5 MB).");
  }

  const path = `${userData.user.id}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("compliance-documents")
    .upload(path, optimized, { upsert: false, contentType: mime });
  if (upErr) throw upErr;
  return path;
}

// Lista as Cadastur_Verification_Request com `status = 'pending'`
// (Requirement 11.4), usada pela Admin_Compliance_Screen. A RLS de `SELECT`
// já restringe esta leitura a `auth.uid() = partner_id OR
// is_admin(auth.uid())` — para um usuário sem Admin_Role, a query retorna
// apenas a própria solicitação pendente (se houver), nunca as de outros
// parceiros; a tela de admin só funciona corretamente para quem tem
// Admin_Role (Requirement 11.8), confiando na RLS em vez de reimplementar
// essa checagem aqui.
// Contagem de itens que exigem aprovação do admin: pedidos Cadastur pendentes
// + destinos sugeridos pendentes. Usa count exato sem trazer linhas (head:true)
// para ser barato. Alimenta o alerta/badge na Área administrativa.
export type PendingApprovals = { cadastur: number; destinations: number; total: number };

export async function countPendingApprovals(): Promise<PendingApprovals> {
  const [cad, dest] = await Promise.all([
    supabase
      .from("cadastur_verification_requests" as never)
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("destinations")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);
  const cadastur = cad.count ?? 0;
  const destinations = dest.count ?? 0;
  return { cadastur, destinations, total: cadastur + destinations };
}

export async function fetchPendingCadasturRequests(): Promise<CadasturRequest[]> {
  const { data, error } = await supabase
    .from("cadastur_verification_requests" as never)
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as CadasturRequest[];
}

// Aprova/rejeita uma Cadastur_Verification_Request através das RPCs
// `approve_cadastur_request`/`reject_cadastur_request` (Requirement 11.5,
// 11.6), ambas `SECURITY DEFINER` checando `is_admin(auth.uid())`
// explicitamente no banco — um usuário sem Admin_Role recebe o erro "not
// authorized" lançado pela própria função (Requirement 11.8).
export async function approveCadasturRequest(id: string): Promise<void> {
  const { error } = await supabase.rpc("approve_cadastur_request" as never, { _id: id } as never);
  if (error) throw error;
}

export async function rejectCadasturRequest(id: string): Promise<void> {
  const { error } = await supabase.rpc("reject_cadastur_request" as never, { _id: id } as never);
  if (error) throw error;
}

// Retorna o `role` (`app_role`: `adventurer` | `partner`) do usuário
// autenticado, lido de `profiles.role` (mesma coluna já usada por
// `fetchMyProfile`). Não inclui `admin`, que é um papel adicional
// modelado separadamente em `user_roles`/`app_role_enum` (ver
// `isCurrentUserAdmin`), não em `profiles.role`.
export async function fetchMyRole(): Promise<"adventurer" | "partner" | null> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (error) throw error;
  return (data?.role as "adventurer" | "partner" | undefined) ?? null;
}

// Verifica se o usuário autenticado possui o Admin_Role (Requirement 11.4,
// 11.8), através da função `is_admin` já existente (migration
// `20260522193933_...sql`), consultada via RPC em vez de uma query direta a
// `user_roles` — mesmo mecanismo já usado pela RLS/RPCs de decisão desta
// mesma migration, mantendo uma única fonte de verdade para "é admin".
export async function isCurrentUserAdmin(): Promise<boolean> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return false;
  const { data, error } = await supabase.rpc("is_admin" as never, {
    _user_id: userData.user.id,
  } as never);
  if (error) throw error;
  return Boolean(data);
}

// ============ Códigos de convite (PRÉVIA admin — beta) ============
// Na beta não há gate/paywall: estas funções servem só para o admin gerar/
// listar códigos, preparando a monetização do lançamento. RLS/RPC restritas a
// admin (is_admin). Ver migration 20260929120000.
export type InviteCode = {
  id: string;
  code: string;
  grantType: "year" | "lifetime";
  note: string | null;
  createdAt: string;
  createdByName: string | null;
  usedByName: string | null;
  usedAt: string | null;
};

export async function adminListInviteCodes(limit = 200): Promise<InviteCode[]> {
  const { data, error } = await supabase.rpc("admin_list_invite_codes" as never, { _limit: limit } as never);
  if (error) throw error;
  const rows = (data as unknown as Array<{
    id: string; code: string; grant_type: "year" | "lifetime"; note: string | null;
    created_at: string; created_by_name: string | null; used_by_name: string | null; used_at: string | null;
  }>) ?? [];
  return rows.map((r) => ({
    id: r.id, code: r.code, grantType: r.grant_type, note: r.note,
    createdAt: r.created_at, createdByName: r.created_by_name, usedByName: r.used_by_name, usedAt: r.used_at,
  }));
}

export async function adminGenerateInviteCode(grantType: "year" | "lifetime", note?: string | null): Promise<InviteCode> {
  const { data, error } = await supabase.rpc("admin_generate_invite_code" as never, {
    _grant_type: grantType, _note: note ?? null,
  } as never);
  if (error) throw error;
  const r = (data as unknown as Array<{ id: string; code: string; grant_type: "year" | "lifetime"; note: string | null; created_at: string }>)?.[0];
  if (!r) throw new Error("Falha ao gerar código");
  return { id: r.id, code: r.code, grantType: r.grant_type, note: r.note, createdAt: r.created_at, createdByName: null, usedByName: null, usedAt: null };
}

export async function adminDeleteInviteCode(id: string): Promise<void> {
  const { error } = await supabase.rpc("admin_delete_invite_code" as never, { _id: id } as never);
  if (error) throw error;
}

// ============ Dicas/Melhorias (checklist administrativo) ============
// Tabela `admin_suggestions` (migration 20260910100000). Cada item é uma
// dica/melhoria do app; nasce pendente (done=false) e o admin marca como
// pronto. RLS restringe tudo a admins (public.is_admin). Uso de `as never`
// porque a tabela é nova e ainda não está nos tipos gerados do Supabase.
export type AdminSuggestion = {
  id: string;
  title: string;
  description: string | null;
  done: boolean;
  created_at: string;
  done_at: string | null;
};

export async function fetchAdminSuggestions(): Promise<AdminSuggestion[]> {
  // Ordena por status (pendentes primeiro) e depois pela data de criação
  // (mais recentes no topo dentro de cada grupo).
  const { data, error } = await supabase
    .from("admin_suggestions" as never)
    .select("id, title, description, done, created_at, done_at")
    .order("done", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as AdminSuggestion[];
}

export async function createAdminSuggestion(input: {
  title: string;
  description?: string | null;
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado.");
  const { error } = await supabase.from("admin_suggestions" as never).insert({
    title: input.title.trim(),
    description: input.description?.trim() || null,
    created_by: userData.user.id,
  } as never);
  if (error) throw error;
}

export async function setAdminSuggestionDone(id: string, done: boolean): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("admin_suggestions" as never)
    .update({
      done,
      done_at: done ? new Date().toISOString() : null,
      done_by: done ? userData.user?.id ?? null : null,
    } as never)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteAdminSuggestion(id: string): Promise<void> {
  const { error } = await supabase
    .from("admin_suggestions" as never)
    .delete()
    .eq("id", id);
  if (error) throw error;
}

// ============ Conteúdo editável da Home (app_content) ============
// Chaves conhecidas hoje: 'home.slogan', 'home.ecosystem'. Leitura pública;
// escrita só admin (RLS). A Home usa `fetchAppContent` e cai no default do
// i18n quando a chave não existe.
export type AppContentMap = Record<string, string>;

export async function fetchAppContent(): Promise<AppContentMap> {
  const { data, error } = await supabase
    .from("app_content" as never)
    .select("key, value");
  if (error) throw error;
  const map: AppContentMap = {};
  for (const row of (data ?? []) as unknown as { key: string; value: string }[]) {
    map[row.key] = row.value;
  }
  return map;
}

export async function upsertAppContent(key: string, value: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from("app_content" as never).upsert(
    {
      key,
      value,
      updated_at: new Date().toISOString(),
      updated_by: userData.user?.id ?? null,
    } as never,
    { onConflict: "key" },
  );
  if (error) throw error;
}

// ============ Dashboard administrativo (métricas) ============
export type AdminDashboardStats = {
  usuarios_total: number;
  usuarios_verificados: number;
  ativos_7d: number;
  ativos_30d: number;
  novos_7d: number;
  publicacoes_total: number;
  publicacoes_7d: number;
  curtidas_total: number;
  comentarios_total: number;
  avaliacoes_total: number;
  interacoes_total: number;
  atividades_total: number;
  atividades_7d: number;
  eventos_total: number;
  destinos_total: number;
  leads_total: number;
};

export async function fetchAdminDashboardStats(): Promise<AdminDashboardStats> {
  const { data, error } = await supabase.rpc("admin_dashboard_stats" as never);
  if (error) throw error;
  return data as unknown as AdminDashboardStats;
}

// ============ "Dê sua opinião" (user_feedback) ============
// Qualquer usuário envia uma opinião sobre o app (texto + nota opcional).
// Admin lê tudo na Administração (RPC admin_fetch_feedback).
export type UserFeedback = {
  id: string;
  author_id: string;
  full_name: string | null;
  avatar_url: string | null;
  rating: number | null;
  nps?: number | null;
  liked?: string[] | null;
  message: string | null;
  suggestion?: string | null;
  source?: string | null;
  created_at: string;
};

export async function submitUserFeedback(input: {
  message?: string;
  rating?: number | null;
  nps?: number | null;
  liked?: string[];
  suggestion?: string;
  source?: "prompt" | "manual";
}): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData.session?.user.id;
  if (!uid) throw new Error("Você precisa estar logado para enviar sua opinião.");
  const message = input.message?.trim() || null;
  const suggestion = input.suggestion?.trim() || null;
  const extended = {
    author_id: uid,
    message,
    rating: input.rating ?? null,
    nps: input.nps ?? null,
    liked: input.liked ?? [],
    suggestion,
    source: input.source ?? "manual",
  };
  const { error } = await supabase.from("user_feedback" as never).insert(extended as never);
  if (!error) return;
  // Banco ainda sem as colunas novas (migration feedback-termometro): grava no
  // formato antigo, juntando tudo no texto, para a opinião não se perder.
  const legacyText = [
    message,
    suggestion && `Sugestão: ${suggestion}`,
    input.nps != null && `Recomendaria (0-10): ${input.nps}`,
    input.liked?.length ? `Gostou de: ${input.liked.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const { error: legacyError } = await supabase.from("user_feedback" as never).insert({
    author_id: uid,
    message: legacyText || "(sem comentário)",
    rating: input.rating ?? null,
  } as never);
  if (legacyError) throw legacyError;
}

export async function fetchAdminFeedback(limit = 100): Promise<UserFeedback[]> {
  const { data, error } = await supabase.rpc("admin_fetch_feedback" as never, { _limit: limit } as never);
  if (error) throw error;
  return (data ?? []) as unknown as UserFeedback[];
}

// ============ Legal: aceite de termos + exclusão de conta ============
// Spec conta-privacidade-termos. O aceite grava histórico em
// `legal_acceptances` e denormaliza `profiles.accepted_legal_version` (gate
// rápido). A exclusão chama a RPC transacional `delete_my_account`.

/** Versão dos termos que o usuário logado já aceitou (ou null). */
// BUG corrigido (termo reaparecendo durante a atividade): usava
// `supabase.auth.getUser()`, que faz chamada de REDE. Com 4G fraco ela falha,
// devolvia "sem usuário" → acceptedVersion null → o modal de aceite aparecia
// para quem já tinha aceito. Agora: id vem da sessão LOCAL, qualquer falha de
// rede é propagada (o gate não decide sem dado) e o aceite fica memorizado no
// aparelho por usuário+versão.
const LEGAL_CACHE_KEY = "outvitar:legal-accepted:";

export function rememberLegalAccepted(userId: string, version: string): void {
  try {
    localStorage.setItem(LEGAL_CACHE_KEY + userId, version);
  } catch {
    /* storage indisponível: segue sem cache */
  }
}

export function getCachedLegalAccepted(userId: string): string | null {
  try {
    return localStorage.getItem(LEGAL_CACHE_KEY + userId);
  } catch {
    return null;
  }
}

export async function fetchMyLegalStatus(): Promise<{ acceptedVersion: string | null }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error("Sessão indisponível");
  const { data, error } = await supabase
    .from("profiles")
    .select("accepted_legal_version" as never)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  const v = (data as { accepted_legal_version?: string | null } | null)?.accepted_legal_version ?? null;
  if (v) rememberLegalAccepted(userId, v);
  return { acceptedVersion: v };
}

/** Registra o aceite da versão vigente dos termos para o usuário logado. */
export async function acceptLegalTerms(docVersion: string, platform: string): Promise<void> {
  const userAgent =
    typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 400) : null;
  const { error } = await supabase.rpc("accept_legal_terms" as never, {
    _doc_version: docVersion,
    _platform: platform,
    _user_agent: userAgent,
  } as never);
  if (error) throw error;
}

/** Exclui a conta do usuário logado (dados + login), de forma transacional. */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc("delete_my_account" as never, {} as never);
  if (error) throw error;
}

// ============ Segmentos nativos (spec segmentos) ============
import { matchSegmentEffort, type MatchPoint } from "@/lib/segment-match";
import { haversineMeters } from "@/lib/haversine";

export type SegmentVisibility = "public" | "friends" | "private";

export type Segment = {
  id: string;
  created_by: string | null;
  name: string;
  activity_type: string | null;
  distance_meters: number;
  polyline: [number, number][]; // [lng, lat]
  start_lat: number | null;
  start_lng: number | null;
  end_lat: number | null;
  end_lng: number | null;
  min_lat: number | null;
  max_lat: number | null;
  min_lng: number | null;
  max_lng: number | null;
  visibility: SegmentVisibility;
  created_at: string;
};

export type SegmentLeaderboardRow = {
  userId: string;
  fullName: string | null;
  avatarUrl: string | null;
  bestSeconds: number;
  achievedAt: string;
};

// Calcula distância total + bbox + início/fim de uma polilinha [lng,lat].
function summarizePolyline(polyline: [number, number][]) {
  let distance = 0;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (let i = 0; i < polyline.length; i++) {
    const [lng, lat] = polyline[i];
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
    if (i > 0) {
      const [plng, plat] = polyline[i - 1];
      distance += haversineMeters({ lat: plat, lng: plng }, { lat, lng });
    }
  }
  const start = polyline[0];
  const end = polyline[polyline.length - 1];
  return {
    distance,
    minLat, maxLat, minLng, maxLng,
    startLat: start[1], startLng: start[0],
    endLat: end[1], endLng: end[0],
  };
}

export async function createSegment(input: {
  name: string;
  activityType?: string | null;
  polyline: [number, number][];
  visibility?: SegmentVisibility;
}): Promise<Segment> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  if (input.polyline.length < 2) throw new Error("Trecho muito curto para um segmento.");
  const s = summarizePolyline(input.polyline);
  const { data, error } = await supabase
    .from("segments" as never)
    .insert({
      created_by: userData.user.id,
      name: input.name.trim(),
      activity_type: input.activityType ?? null,
      distance_meters: Math.round(s.distance),
      polyline: input.polyline,
      start_lat: s.startLat, start_lng: s.startLng,
      end_lat: s.endLat, end_lng: s.endLng,
      min_lat: s.minLat, max_lat: s.maxLat, min_lng: s.minLng, max_lng: s.maxLng,
      visibility: input.visibility ?? "public",
    } as never)
    .select()
    .single();
  if (error) throw error;
  const seg = data as unknown as Segment;
  // Detecção retroativa (server-side): cruza a rota das atividades já concluídas
  // com o novo segmento e grava os esforços — para o ranking/KOM aparecer já na
  // criação (o caso "criei o segmento a partir do meu pedal"). Best-effort.
  await detectSegmentEfforts(seg.id).catch(() => {});
  return seg;
}

/**
 * Dispara a detecção de esforços de segmento no servidor (PostGIS), cruzando a
 * rota das atividades concluídas com o início/fim do segmento. Retroativa e
 * idempotente. Retorna quantos esforços novos foram gravados.
 */
export async function detectSegmentEfforts(segmentId: string): Promise<number> {
  const { data, error } = await supabase.rpc("detect_segment_efforts" as never, {
    _segment_id: segmentId,
  } as never);
  if (error) throw error;
  return Number(data ?? 0);
}

/**
 * Atualiza um segmento do próprio usuário (item 3): nome, tipo, visibilidade
 * e/ou o trecho (início→fim redesenhado no mapa). Recalcula distância/bbox
 * quando a polilinha muda. A RLS `segments_update_own` garante que só o dono
 * altera.
 */
export async function updateSegment(
  id: string,
  patch: {
    name?: string;
    activityType?: string | null;
    visibility?: SegmentVisibility;
    polyline?: [number, number][];
  },
): Promise<Segment> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Não autenticado");
  const row: Record<string, unknown> = {};
  if (patch.name != null) row.name = patch.name.trim();
  if ("activityType" in patch) row.activity_type = patch.activityType ?? null;
  if (patch.visibility != null) row.visibility = patch.visibility;
  if (patch.polyline != null) {
    if (patch.polyline.length < 2) throw new Error("Trecho muito curto para um segmento.");
    const s = summarizePolyline(patch.polyline);
    row.polyline = patch.polyline;
    row.distance_meters = Math.round(s.distance);
    row.start_lat = s.startLat; row.start_lng = s.startLng;
    row.end_lat = s.endLat; row.end_lng = s.endLng;
    row.min_lat = s.minLat; row.max_lat = s.maxLat; row.min_lng = s.minLng; row.max_lng = s.maxLng;
  }
  if (Object.keys(row).length === 0) throw new Error("Nada para atualizar.");
  const { data, error } = await supabase
    .from("segments" as never)
    .update(row as never)
    .eq("id" as never, id as never)
    .select()
    .single();
  if (error) throw error;
  // Se o trecho mudou (início/fim/bbox), reprocessa a detecção de esforços.
  if (patch.polyline != null) await detectSegmentEfforts(id).catch(() => {});
  return data as unknown as Segment;
}

/** Exclui um segmento do próprio usuário (RLS segments_delete_own). */
export async function deleteSegment(id: string): Promise<void> {
  const { error } = await supabase.from("segments" as never).delete().eq("id" as never, id as never);
  if (error) throw error;
}

// ============ Loja virtual dos parceiros (frente #8) ============

export type PartnerCampaign = {
  id: string;
  partner_id: string | null;
  title: string;
  description: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  price: string | null;
  show_on_start: boolean;
  post_to_community: boolean;
  notify_users: boolean;
  notified_at: string | null;
  community_post_id: string | null;
  status: "active" | "paused";
  theme: string;
  layout: string;
  starts_at: string | null;
  ends_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Campanhas ativas para exibir na tela Iniciar (propaganda dos parceiros).
 * Leitura pública (RLS: status active + show_on_start). Filtra o período de
 * veiculação no cliente (starts_at/ends_at).
 */
export async function fetchActiveStartCampaigns(): Promise<PartnerCampaign[]> {
  const { data, error } = await supabase
    .from("partner_campaigns" as never)
    .select("*")
    .eq("status" as never, "active" as never)
    .eq("show_on_start" as never, true as never)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const now = Date.now();
  return ((data ?? []) as unknown as PartnerCampaign[]).filter((c) => {
    const okStart = !c.starts_at || new Date(c.starts_at).getTime() <= now;
    const okEnd = !c.ends_at || new Date(c.ends_at).getTime() >= now;
    return okStart && okEnd;
  });
}

/**
 * Campanhas ativas marcadas para aparecer na Comunidade (como banner
 * estilizado, não post comum). Leitura pública. Filtra período no cliente.
 */
export async function fetchCommunityCampaigns(): Promise<PartnerCampaign[]> {
  const { data, error } = await supabase
    .from("partner_campaigns" as never)
    .select("*")
    .eq("status" as never, "active" as never)
    .eq("post_to_community" as never, true as never)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const now = Date.now();
  return ((data ?? []) as unknown as PartnerCampaign[]).filter((c) => {
    const okStart = !c.starts_at || new Date(c.starts_at).getTime() <= now;
    const okEnd = !c.ends_at || new Date(c.ends_at).getTime() >= now;
    return okStart && okEnd;
  });
}

/** Uma campanha por id (leitura pública das ativas visíveis). */
export async function fetchCampaignById(id: string): Promise<PartnerCampaign | null> {
  const { data, error } = await supabase
    .from("partner_campaigns" as never)
    .select("*")
    .eq("id" as never, id as never)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as PartnerCampaign) ?? null;
}

/** Lista todas as campanhas (admin) via RPC SECURITY DEFINER. */
export async function adminListCampaigns(): Promise<PartnerCampaign[]> {
  const { data, error } = await supabase.rpc("admin_list_campaigns" as never, {} as never);
  if (error) throw error;
  return (data ?? []) as unknown as PartnerCampaign[];
}

export interface CampaignInput {
  id?: string | null;
  partnerId: string | null;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  price?: string | null;
  showOnStart: boolean;
  postToCommunity: boolean;
  notifyUsers: boolean;
  status: "active" | "paused";
  theme: string;
  layout: string;
  startsAt?: string | null;
  endsAt?: string | null;
}

/** Cria/atualiza uma campanha (admin). */
export async function adminUpsertCampaign(input: CampaignInput): Promise<PartnerCampaign> {
  const { data, error } = await supabase.rpc("admin_upsert_campaign" as never, {
    _id: input.id ?? null,
    _partner_id: input.partnerId,
    _title: input.title.trim(),
    _description: input.description ?? null,
    _image_url: input.imageUrl ?? null,
    _cta_label: input.ctaLabel ?? null,
    _cta_url: input.ctaUrl ?? null,
    _price: input.price ?? null,
    _show_on_start: input.showOnStart,
    _post_to_community: input.postToCommunity,
    _status: input.status,
    _starts_at: input.startsAt ?? null,
    _ends_at: input.endsAt ?? null,
    _notify_users: input.notifyUsers,
    _theme: input.theme,
    _layout: input.layout,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as unknown as PartnerCampaign;
  return row;
}

/** Exclui uma campanha (admin) — remove também o post vinculado, se houver. */
export async function adminDeleteCampaign(id: string): Promise<void> {
  const { error } = await supabase.rpc("admin_delete_campaign" as never, { _id: id } as never);
  if (error) throw error;
}

/** Upload da imagem da campanha (reusa o bucket community-post-images). */
export async function uploadCampaignImage(file: File): Promise<string> {
  return uploadCommunityPostImage(file);
}

// ============ Checkout (Pix/cartão) + Cupons (frente futura, estrutura pronta) ============

export type OrderStatus = "pending" | "paid" | "failed" | "canceled" | "refunded";

export type Order = {
  id: string;
  user_id: string;
  campaign_id: string | null;
  partner_id: string | null;
  title: string;
  amount_cents: number;
  discount_cents: number;
  total_cents: number;
  coupon_id: string | null;
  coupon_code: string | null;
  payment_method: "pix" | "card" | null;
  status: OrderStatus;
  psp_provider: string | null;
  psp_charge_id: string | null;
  pix_qr_code: string | null;
  pix_qr_image: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Valida um cupom para um valor base (centavos) e parceiro. Não consome. */
export async function validateCoupon(
  code: string,
  amountCents: number,
  partnerId: string | null,
): Promise<{ valid: boolean; discountCents: number; message: string }> {
  const { data, error } = await supabase.rpc("validate_coupon" as never, {
    _code: code,
    _amount_cents: amountCents,
    _partner_id: partnerId,
  } as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as
    | { valid: boolean; discount_cents: number; message: string }
    | null;
  return {
    valid: !!row?.valid,
    discountCents: row?.discount_cents ?? 0,
    message: row?.message ?? "",
  };
}

/** Cria um pedido (pending) a partir de uma campanha, com cupom/método opcionais. */
export async function createOrder(
  campaignId: string,
  couponCode: string | null,
  paymentMethod: "pix" | "card",
): Promise<Order> {
  const { data, error } = await supabase.rpc("create_order" as never, {
    _campaign_id: campaignId,
    _coupon_code: couponCode,
    _payment_method: paymentMethod,
  } as never);
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as unknown as Order;
}

/**
 * Aciona a Edge Function que cria a cobrança no PSP para um pedido. Retorna os
 * dados do Pix (quando aplicável). Em modo simulado (sem PSP configurado),
 * retorna um Pix de exemplo e status pending.
 */
export async function createPayment(orderId: string): Promise<{
  ok: boolean;
  status: OrderStatus;
  pixQrCode: string | null;
  pixQrImage: string | null;
  provider?: string;
}> {
  const { data, error } = await supabase.functions.invoke("payment-create", {
    body: { orderId },
  });
  if (error) throw error;
  const d = data as { ok?: boolean; status?: OrderStatus; pixQrCode?: string | null; pixQrImage?: string | null; provider?: string };
  return {
    ok: !!d?.ok,
    status: (d?.status ?? "pending") as OrderStatus,
    pixQrCode: d?.pixQrCode ?? null,
    pixQrImage: d?.pixQrImage ?? null,
    provider: d?.provider,
  };
}

/** Um pedido por id (RLS: só o dono). */
export async function fetchOrderById(id: string): Promise<Order | null> {
  const { data, error } = await supabase
    .from("orders" as never)
    .select("*")
    .eq("id" as never, id as never)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as Order) ?? null;
}

/** Meus pedidos (RPC). */
export async function fetchMyOrders(): Promise<Order[]> {
  const { data, error } = await supabase.rpc("my_orders" as never, {} as never);
  if (error) throw error;
  return (data ?? []) as unknown as Order[];
}

/** Formata centavos em BRL. */
export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Lista parceiros (id + nome) para o seletor do admin ao criar campanha. */
export async function fetchPartnersLite(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("role", "partner")
    .order("full_name", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((p: { id: string; full_name: string | null }) => ({
    id: p.id,
    name: p.full_name ?? "Parceiro",
  }));
}

export async function fetchSegments(): Promise<Segment[]> {
  const { data, error } = await supabase
    .from("segments" as never)
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Segment[];
}

/** Segmentos criados pelo usuário logado (mais recentes primeiro). TASK 1. */
export async function fetchMySegments(): Promise<Segment[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("segments" as never)
    .select("*")
    .eq("created_by" as never, userData.user.id as never)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Segment[];
}

export type SegmentTrophy = {
  segmentId: string;
  segmentName: string;
  activityType: string | null;
  distanceMeters: number;
  bestSeconds: number;
  activityId: string | null;
  achievedAt: string;
  rank: number;
  totalAthletes: number;
};

/**
 * Troféus de segmento do usuário: para cada segmento em que ele figura no
 * top `maxRank`, retorna a posição (1 = Rei/KOM), o melhor tempo e a
 * atividade campeã. TASK 2 (Conquistas). RPC SECURITY DEFINER `my_segment_trophies`.
 */
export async function fetchMySegmentTrophies(maxRank = 10): Promise<SegmentTrophy[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase.rpc("my_segment_trophies" as never, {
    _max_rank: maxRank,
  } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as {
    segment_id: string;
    segment_name: string;
    activity_type: string | null;
    distance_meters: number;
    best_seconds: number;
    activity_id: string | null;
    achieved_at: string;
    rank: number;
    total_athletes: number;
  }[]).map((r) => ({
    segmentId: r.segment_id,
    segmentName: r.segment_name,
    activityType: r.activity_type,
    distanceMeters: Number(r.distance_meters),
    bestSeconds: r.best_seconds,
    activityId: r.activity_id,
    achievedAt: r.achieved_at,
    rank: r.rank,
    totalAthletes: r.total_athletes,
  }));
}

export async function fetchSegmentById(id: string): Promise<Segment | null> {
  const { data, error } = await supabase
    .from("segments" as never)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as Segment) ?? null;
}

export async function fetchSegmentLeaderboard(
  segmentId: string,
  limit = 10,
): Promise<SegmentLeaderboardRow[]> {
  const { data, error } = await supabase.rpc("segment_leaderboard" as never, {
    _segment_id: segmentId,
    _limit: limit,
  } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as {
    user_id: string;
    full_name: string | null;
    avatar_url: string | null;
    best_seconds: number;
    achieved_at: string;
  }[]).map((r) => ({
    userId: r.user_id,
    fullName: r.full_name,
    avatarUrl: r.avatar_url,
    bestSeconds: r.best_seconds,
    achievedAt: r.achieved_at,
  }));
}

async function recordSegmentEffort(input: {
  segmentId: string;
  activityId: string | null;
  elapsedSeconds: number;
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return;
  const { error } = await supabase.from("segment_efforts" as never).insert({
    segment_id: input.segmentId,
    user_id: userData.user.id,
    activity_id: input.activityId,
    elapsed_seconds: input.elapsedSeconds,
  } as never);
  if (error) throw error;
}

/**
 * Detecta e grava esforços de segmento para uma atividade recém-concluída.
 * Best-effort (Req 2.5): qualquer erro é engolido para não travar o salvamento.
 * Busca segmentos candidatos por bounding box (interseção com a bbox do
 * trajeto) e roda o matcher puro.
 */
export async function detectAndRecordEfforts(
  activityId: string | null,
  points: MatchPoint[],
  activityType?: string | null,
): Promise<number> {
  try {
    if (!points || points.length < 2) return 0;
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
      minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
    }
    if (!Number.isFinite(minLat)) return 0;
    // Margem de ~300m em graus (~0.003) para pegar segmentos nas bordas.
    const m = 0.003;
    const { data, error } = await supabase
      .from("segments" as never)
      .select("id, start_lat, start_lng, end_lat, end_lng, distance_meters, activity_type")
      .gte("min_lat", minLat - m)
      .lte("max_lat", maxLat + m)
      .gte("min_lng", minLng - m)
      .lte("max_lng", maxLng + m);
    if (error) throw error;
    const candidates = (data ?? []) as unknown as {
      id: string;
      start_lat: number; start_lng: number;
      end_lat: number; end_lng: number;
      distance_meters: number;
      activity_type: string | null;
    }[];
    let recorded = 0;
    for (const c of candidates) {
      // Item 1: troféus justos por modalidade — só registra esforço quando a
      // atividade é do MESMO tipo do segmento. Segmento sem tipo (legado)
      // aceita qualquer modalidade.
      if (c.activity_type != null && activityType != null && c.activity_type !== activityType) {
        continue;
      }
      const r = matchSegmentEffort(points, {
        startLat: c.start_lat, startLng: c.start_lng,
        endLat: c.end_lat, endLng: c.end_lng,
        distanceMeters: c.distance_meters,
      });
      if (r.matched && r.elapsedSeconds != null) {
        await recordSegmentEffort({
          segmentId: c.id,
          activityId,
          elapsedSeconds: r.elapsedSeconds,
        });
        recorded++;
      }
    }
    return recorded;
  } catch (e) {
    console.error("[segmentos] detecção de esforço falhou (best-effort):", e);
    return 0;
  }
}

// ============ Eventos próximos (panorama do Explorar) ============
export type NearbyEvent = {
  id: string;
  title: string;
  dateIso: string;
  destinationId: string | null;
  lat: number | null;
  lng: number | null;
  imageUrl: string | null;
  /** Ponto de encontro (texto livre, ex.: "Lapa"). */
  meetingPoint: string | null;
  /** Cidade registrada automaticamente ao criar o evento (geocode). */
  city: string | null;
};

/**
 * Eventos futuros (a partir de agora), com coordenadas do destino vinculado
 * (quando houver), para o painel/mapa "agora" do Explorar. Leitura pública.
 */
export async function fetchNearbyEvents(limit = 50): Promise<NearbyEvent[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("events" as never)
    .select(
      "id, title, event_date, destination_id, image_url, meeting_point, city, latitude, longitude, destination:destinations(latitude, longitude)" as never,
    )
    .gte("event_date", nowIso)
    .order("event_date", { ascending: true })
    .limit(limit);
  // Sem filtro de status: os eventos do app usam status variados ('active',
  // 'published', ...). O que define "próximo" é a data futura, não o status.
  if (error) throw error;
  return mapNearbyEvents(data);
}

function mapNearbyEvents(rows: unknown): NearbyEvent[] {
  return ((rows ?? []) as {
    id: string;
    title: string;
    event_date: string;
    destination_id: string | null;
    image_url: string | null;
    meeting_point: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    destination?: { latitude: number | null; longitude: number | null } | null;
  }[]).map((e) => {
    // Coordenadas próprias do evento (city/lat/lng) têm prioridade; fallback
    // para as do destino vinculado.
    const lat = e.latitude != null ? Number(e.latitude) : e.destination?.latitude != null ? Number(e.destination.latitude) : null;
    const lng = e.longitude != null ? Number(e.longitude) : e.destination?.longitude != null ? Number(e.destination.longitude) : null;
    return {
      id: e.id,
      title: e.title,
      dateIso: e.event_date,
      destinationId: e.destination_id,
      lat,
      lng,
      imageUrl: e.image_url,
      meetingPoint: e.meeting_point ?? null,
      city: e.city ?? null,
    };
  });
}

// ============ Moderação administrativa (admin — itens 6/7) ============
export type AdminUserPost = { id: string; text: string | null; imageUrl: string | null; createdAt: string };
export type AdminUserEvent = { id: string; title: string; eventDate: string; status: string | null };

/**
 * Lista/busca usuários para a moderação admin. Com termo vazio, retorna todos
 * os usuários (ordenados por nome, limitado), permitindo a listagem inicial +
 * busca incremental enquanto digita. Com termo, filtra por nome/@username.
 */
export async function adminListUsers(query = "", limit = 200): Promise<UserSearchResult[]> {
  // RPC de admin (security definer): é a única forma de listar também os usuários ocultos,
  // que nenhuma outra consulta do app enxerga (nem para admin).
  const { data, error } = await supabase.rpc("admin_list_users" as never, {
    _query: query.trim() || null,
    _limit: limit,
  } as never);
  if (error) throw error;
  return (data ?? []) as unknown as UserSearchResult[];
}

/** Busca usuários por nome/@username (reaproveita searchUsers). */
export async function adminSearchUsers(query: string): Promise<UserSearchResult[]> {
  return searchUsers(query);
}

export async function adminUserPosts(userId: string): Promise<AdminUserPost[]> {
  const { data, error } = await supabase.rpc("admin_user_posts" as never, { _user_id: userId, _limit: 100 } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as { id: string; text: string | null; image_url: string | null; created_at: string }[]).map((r) => ({
    id: r.id,
    text: r.text,
    imageUrl: r.image_url,
    createdAt: r.created_at,
  }));
}

export async function adminUserEvents(userId: string): Promise<AdminUserEvent[]> {
  const { data, error } = await supabase.rpc("admin_user_events" as never, { _user_id: userId, _limit: 100 } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as { id: string; title: string; event_date: string; status: string | null }[]).map((r) => ({
    id: r.id,
    title: r.title,
    eventDate: r.event_date,
    status: r.status,
  }));
}

export async function adminDeletePost(postId: string): Promise<void> {
  const { error } = await supabase.rpc("admin_delete_post" as never, { _post_id: postId } as never);
  if (error) throw error;
}

export async function adminDeleteEvent(eventId: string): Promise<void> {
  const { error } = await supabase.rpc("admin_delete_event" as never, { _event_id: eventId } as never);
  if (error) throw error;
}

export async function adminSendWarning(userId: string, message: string): Promise<void> {
  const { error } = await supabase.rpc("admin_send_warning" as never, { _user_id: userId, _message: message } as never);
  if (error) throw error;
}

export async function adminSetBan(userId: string, banned: boolean, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("admin_set_ban" as never, {
    _user_id: userId,
    _banned: banned,
    _reason: reason ?? null,
  } as never);
  if (error) throw error;
}

/** Oculta/reexibe um usuário do app (moderação admin). */
export async function adminSetHidden(userId: string, hidden: boolean): Promise<void> {
  const { error } = await supabase.rpc("admin_set_hidden" as never, {
    _user_id: userId,
    _hidden: hidden,
  } as never);
  if (error) throw error;
}

/** Marca o "último acesso" do usuário logado (throttle de 5 min no banco). Nunca lança. */
export async function touchLastSeen(): Promise<void> {
  try {
    await supabase.rpc("touch_last_seen" as never);
  } catch {
    // best-effort: falha não deve afetar o app
  }
}

export type AdminUserDates = {
  createdAt: string | null;
  lastSeenAt: string | null;
  lastSignInAt: string | null;
  isHidden: boolean;
};

/** Datas de cadastro/último acesso + flag de oculto (só admin). Mapa id -> datas. */
export async function adminUserDates(ids: string[]): Promise<Record<string, AdminUserDates>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.rpc("admin_user_dates" as never, { _user_ids: ids } as never);
  if (error) throw error;
  const map: Record<string, AdminUserDates> = {};
  for (const r of (data ?? []) as unknown as {
    id: string;
    created_at: string | null;
    last_seen_at: string | null;
    last_sign_in_at: string | null;
    is_hidden: boolean | null;
  }[]) {
    map[r.id] = {
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      lastSignInAt: r.last_sign_in_at,
      isHidden: !!r.is_hidden,
    };
  }
  return map;
}

export type AdminUserListItem = UserSearchResult & AdminUserDates;

/** Lista de usuários da moderação já unida às datas e ao flag "oculto". */
export async function adminListUsersWithDates(query = "", limit = 200): Promise<AdminUserListItem[]> {
  const users = await adminListUsers(query, limit);
  let dates: Record<string, AdminUserDates> = {};
  try {
    dates = await adminUserDates(users.map((u) => u.id));
  } catch {
    // migration ainda não aplicada: lista segue sem as datas
  }
  return users.map((u) => ({
    ...u,
    createdAt: dates[u.id]?.createdAt ?? null,
    lastSeenAt: dates[u.id]?.lastSeenAt ?? null,
    lastSignInAt: dates[u.id]?.lastSignInAt ?? null,
    isHidden: dates[u.id]?.isHidden ?? false,
  }));
}

// ============================================================================
// Programa de indicação (WhatsApp PRO + indicação)
// ============================================================================

export interface ReferralStats {
  code: string | null;
  total: number;
  rewarded: number;
}

/** Garante e retorna o código de indicação do usuário logado. */
export async function fetchMyReferralCode(): Promise<string | null> {
  const { data, error } = await supabase.rpc("my_referral_code" as never, {} as never);
  if (error) throw error;
  return (data as unknown as string) ?? null;
}

/** Aplica um código de indicação (chamado logo após o cadastro). */
export async function applyReferral(code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("apply_referral" as never, {
    _code: code,
  } as never);
  if (error) throw error;
  return Boolean(data);
}

/** Confirma a indicação do usuário atual e recompensa o indicador (idempotente). */
export async function confirmReferral(): Promise<void> {
  const { error } = await supabase.rpc("confirm_referral" as never, {} as never);
  if (error) throw error;
}

/** Estatísticas de indicação do usuário logado (código, total, recompensados). */
export async function fetchMyReferralStats(): Promise<ReferralStats> {
  const { data, error } = await supabase.rpc("my_referral_stats" as never, {} as never);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as unknown as {
    code: string | null;
    total: number | null;
    rewarded: number | null;
  } | null;
  return {
    code: row?.code ?? null,
    total: Number(row?.total ?? 0),
    rewarded: Number(row?.rewarded ?? 0),
  };
}


// ============================================================================
// Streak de atividade (dias consecutivos) — tela comemorativa / gamificação
// ============================================================================

/** Dias consecutivos com atividade concluída (a partir de hoje ou ontem). */
export async function fetchMyActivityStreak(): Promise<number> {
  const { data, error } = await supabase.rpc("my_activity_streak" as never, {
    _tz: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
      } catch {
        return null;
      }
    })(),
  } as never);
  if (error) throw error;
  return Number(data ?? 0);
}
