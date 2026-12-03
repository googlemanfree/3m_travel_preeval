import { useState } from "react";

type Props = {
  /** Adresse de la publication Facebook (affichée en lien direct). */
  postUrl: string;
  /** Adresse complète de l'intégration Facebook (chargée seulement après le clic du visiteur). */
  embedSrc: string;
  title: string;
};

/**
 * Publication Facebook intégrée « au clic » : tant que le visiteur n'a pas demandé l'affichage, aucune requête
 * n'est envoyée à facebook.com (ni cookies, ni adresse IP transmise). Un lien direct reste disponible.
 */
export default function FacebookPostOnDemand({ postUrl, embedSrc, title }: Props) {
  const [shown, setShown] = useState(false);
  return (
    <div className="aspect-[500/718] w-full overflow-hidden rounded-xl bg-slate-100">
      {shown ? (
        <iframe
          title={title}
          src={embedSrc}
          className="h-full w-full border-0"
          scrolling="no"
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center" data-testid="facebook-post-placeholder">
          <p className="max-w-sm text-sm leading-6 text-slate-700">
            Cette publication est hébergée par Facebook. Pour protéger votre vie privée, elle ne se charge qu’à votre demande : Facebook ne reçoit aucune information tant que vous ne cliquez pas.
          </p>
          <button
            type="button"
            onClick={() => setShown(true)}
            className="touch-target inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Afficher la publication Facebook
          </button>
          <a href={postUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-blue-800 underline underline-offset-2">
            Ou l’ouvrir directement sur Facebook
          </a>
        </div>
      )}
    </div>
  );
}
