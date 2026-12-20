import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, Home } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

export default function NotFound() {
  const [location, setLocation] = useLocation();
  const configQuery = trpc.routeHealth.getPublic404Config.useQuery(undefined, { staleTime: 5 * 60 * 1000, retry: false });
  const record404 = trpc.routeHealth.record404.useMutation();
  const config = configQuery.data;

  useEffect(() => {
    record404.mutate({ path: `${location || window.location.pathname}${window.location.search}`, referrer: document.referrer || "" });
    // Le journal ne doit être écrit qu'une fois par affichage de cette page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  const links = config?.links?.length ? config.links : [
    { label: "Retour à l’accueil", href: "/" },
    { label: "Évaluation de profil", href: "/evaluation" },
    { label: "Accéder à mon espace", href: "/mon-espace" },
    { label: "Contacter 3M TRAVEL AGENCY", href: "/contact" },
  ];

  const handleLink = (href: string) => {
    if (href.startsWith("/")) setLocation(href);
  };

  return (
    <main className="flex min-h-[70vh] w-full items-center justify-center bg-[var(--brand-paper,#faf8f3)] px-4 py-10">
      <section className="carnet-lost w-full max-w-2xl" aria-labelledby="not-found-title">
        {/* Tableau des départs : le code 404 tient lieu de vol, l'escale demandée n'est pas desservie. */}
        <div className="carnet-lost__board">
          <span className="carnet-lost__code" aria-hidden="true">404</span>
          <span className="carnet-lost__route" aria-hidden="true" />
          <span className="carnet-lost__status">Escale introuvable</span>
        </div>
        <div className="px-5 py-8 text-center sm:px-8">
          <p className="section-kicker mb-3">Erreur 404</p>
          <h1 id="not-found-title" className="mb-3 text-4xl text-slate-900">{config?.title ?? "Page introuvable"}</h1>
          <p className="mx-auto mb-8 max-w-xl whitespace-pre-line leading-relaxed text-slate-600">{config?.message ?? "La page que vous recherchez n’existe pas ou n’est plus disponible. Vérifiez le lien ou revenez à l’accueil pour poursuivre votre démarche."}</p>

          <div id="not-found-button-group" className="grid gap-3 sm:grid-cols-2" aria-label="Liens utiles">
            {links.map((link, index) => link.href.startsWith("/") ? (
              <Button key={`${link.label}-${link.href}`} onClick={() => handleLink(link.href)} variant={index === 0 ? "default" : "outline"} className={index === 0 ? "min-h-11 justify-center bg-[#0a2b5c] text-white hover:bg-[#071a36]" : "min-h-11 justify-center border-slate-300 text-slate-700 hover:border-[#b8892c] hover:bg-[#f7f3ea]"}>
                {link.href === "/" && <Home className="w-4 h-4 mr-2" aria-hidden="true" />}
                {link.label}
              </Button>
            ) : (
              <a key={`${link.label}-${link.href}`} href={link.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:border-[#b8892c] hover:bg-[#f7f3ea]">
                {link.label}<ArrowUpRight className="w-4 h-4 ml-2" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
