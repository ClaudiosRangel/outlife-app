// Loja (aba da barra de baixo, antes "Comunidade"): ofertas dos parceiros,
// meus pedidos e acesso aos parceiros. A Comunidade (feed) foi para o Início.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Briefcase, Search, ShoppingBag, Store } from "lucide-react";
import { StatusBar } from "@/components/StatusBar";
import { CampaignCard } from "@/components/StartCampaignBanner";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchCommunityCampaigns } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/mercado")({
  component: LojaPage,
  head: () => ({
    meta: [
      { title: "Loja — OutVitar" },
      { name: "description", content: "Ofertas dos parceiros OutVitar: equipamentos, guias, passeios e mais." },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function LojaPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: campaigns = [], isLoading } = useQuery({
    queryKey: ["community-campaigns"],
    queryFn: fetchCommunityCampaigns,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  return (
    <div className="animate-float-up pb-8">
      <div className="bg-gradient-forest px-5 pb-5 text-white">
        <StatusBar light />
        <div className="flex items-center justify-between pt-1">
          <h1 className="font-display text-2xl font-semibold">Loja</h1>
          {user && (
            <Link
              to="/pedidos"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold backdrop-blur-md"
            >
              <ShoppingBag size={14} /> Meus pedidos
            </Link>
          )}
        </div>
        <p className="mt-1 text-sm text-white/75">Ofertas dos parceiros OutVitar</p>
      </div>

      <section className="mt-4 space-y-4 px-5">
        {isLoading ? (
          [0, 1].map((i) => <Skeleton key={i} className="h-44 w-full rounded-3xl" />)
        ) : campaigns.length === 0 ? (
          <div className="rounded-2xl bg-card p-6 text-center shadow-card">
            <Store className="mx-auto text-muted-foreground" size={28} />
            <p className="mt-2 text-sm text-muted-foreground">Nenhuma oferta no momento. Volte em breve!</p>
          </div>
        ) : (
          campaigns.map((c) => (
            <CampaignCard
              key={c.id}
              c={c}
              onClick={() => navigate({ to: "/oferta/$campaignId", params: { campaignId: c.id } })}
            />
          ))
        )}
      </section>

      <section className="mt-6 space-y-3 px-5">
        <Link
          to="/marketplace"
          className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-card active:scale-[0.98]"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Search size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-semibold">Encontre parceiros</span>
            <span className="block text-xs text-muted-foreground">Guias, pousadas, equipamentos, fotógrafos e mais.</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-muted-foreground" />
        </Link>
        <Link
          to="/compliance"
          className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-card active:scale-[0.98]"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-600">
            <Briefcase size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-semibold">Seja um parceiro</span>
            <span className="block text-xs text-muted-foreground">Venda seus produtos e serviços para a comunidade OutVitar.</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-muted-foreground" />
        </Link>
      </section>
    </div>
  );
}
