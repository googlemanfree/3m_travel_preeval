import { useEffect, useRef, useState } from "react";
import "@/styles/carnetSerie34.css";

/**
 * Illustration originale — Études à l'étranger, style carnet de voyage (série 34).
 * Carte au trait : départ de Yaoundé (YAO), trajets pointillés vers quatre villes universitaires fréquentes.
 * Papier ivoire, encre bleu nuit, escales dorées ; aucune ressource externe, aucune boucle d'animation.
 * Les trajets apparaissent une fois quand la carte entre à l'écran (coupé si les animations sont réduites).
 */
type Layout = {
  width: number;
  height: number;
  origin: { x: number; y: number };
  code: number;
  city: number;
  stops: ReadonlyArray<{ code: string; city: string; x: number; y: number; path: string }>;
};

// Ordinateur : carte large. Mobile : même carte resserrée, textes plus grands pour rester lisibles à 360 px.
const WIDE: Layout = {
  width: 760,
  height: 300,
  origin: { x: 372, y: 238 },
  code: 20,
  city: 11.5,
  stops: [
    { code: "YUL", city: "Montréal", x: 150, y: 92, path: "M372 238 Q250 120 150 92" },
    { code: "CDG", city: "Paris", x: 372, y: 70, path: "M372 238 Q340 150 372 70" },
    { code: "BRU", city: "Bruxelles", x: 500, y: 86, path: "M372 238 Q470 170 500 86" },
    { code: "BER", city: "Berlin", x: 628, y: 104, path: "M372 238 Q560 200 628 104" },
  ],
};

const COMPACT: Layout = {
  width: 360,
  height: 280,
  origin: { x: 150, y: 222 },
  code: 17,
  city: 11,
  stops: [
    { code: "YUL", city: "Montréal", x: 48, y: 108, path: "M150 222 Q90 160 48 108" },
    { code: "CDG", city: "Paris", x: 132, y: 72, path: "M150 222 Q120 150 132 72" },
    { code: "BRU", city: "Bruxelles", x: 222, y: 84, path: "M150 222 Q210 160 222 84" },
    { code: "BER", city: "Berlin", x: 308, y: 118, path: "M150 222 Q270 200 308 118" },
  ],
};

function RouteMap({ layout, className, titleId }: { layout: Layout; className: string; titleId: string }) {
  const { width, height, origin } = layout;
  const compact = layout === COMPACT;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-labelledby={titleId}>
      <title id={titleId}>Itinéraire d'études : de Yaoundé vers Montréal, Paris, Bruxelles et Berlin</title>
      {/* Graticule discret */}
      <g stroke="#0a2b5c" strokeOpacity="0.07" strokeWidth="1" fill="none">
        {[0.2, 0.4, 0.6, 0.8].map((f) => (
          <path key={`lat-${f}`} d={`M0 ${height * f} Q${width / 2} ${height * f - 18} ${width} ${height * f}`} />
        ))}
        {[0.16, 0.33, 0.5, 0.67, 0.84].map((f) => (
          <path key={`lon-${f}`} d={`M${width * f} 0 Q${width * f + (f - 0.5) * 60} ${height / 2} ${width * f} ${height}`} />
        ))}
      </g>

      {/* En-tête du carnet */}
      <text x={compact ? 18 : 28} y={compact ? 30 : 40} fill="#8a5a12" fontSize={compact ? 10 : 11} fontWeight="800" letterSpacing="2.2">ITINÉRAIRE D'ÉTUDES</text>
      <path d={compact ? "M18 39 H116" : "M28 50 H132"} stroke="#b8892c" strokeWidth="1.5" strokeDasharray="4 3" />

      {/* Trajets */}
      <g fill="none" stroke="#0a2b5c" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round">
        {layout.stops.map((stop) => (
          <path key={stop.code} d={stop.path} data-route="" strokeDasharray="6 6" />
        ))}
      </g>

      {/* Escales d'arrivée */}
      {layout.stops.map((stop) => (
        <g key={`stop-${stop.code}`}>
          <circle cx={stop.x} cy={stop.y} r="7" fill="#fffdf7" stroke="#b8892c" strokeWidth="2" />
          <circle cx={stop.x} cy={stop.y} r="2.5" fill="#b8892c" />
          <text x={stop.x} y={stop.y - 15} textAnchor="middle" fill="#0a2b5c" fontFamily="var(--font-display, Georgia, serif)" fontSize={layout.code} fontWeight="600" letterSpacing="1.5">{stop.code}</text>
          <text x={stop.x} y={stop.y + 23} textAnchor="middle" fill="#475569" fontSize={layout.city} fontWeight="600">{stop.city}</text>
        </g>
      ))}

      {/* Départ : Yaoundé */}
      <circle cx={origin.x} cy={origin.y} r="11" fill="#0a2b5c" />
      <circle cx={origin.x} cy={origin.y} r="16" fill="none" stroke="#e2c27a" strokeWidth="1.5" />
      <text x={origin.x + 26} y={origin.y - 2} fill="#0a2b5c" fontFamily="var(--font-display, Georgia, serif)" fontSize={layout.code + 2} fontWeight="600" letterSpacing="1.5">YAO</text>
      <text x={origin.x + 26} y={origin.y + 16} fill="#475569" fontSize={layout.city} fontWeight="600">Yaoundé · départ</text>

      {/* Toque, au trait, près du départ */}
      <g transform={`translate(${origin.x - (compact ? 120 : 122)} ${origin.y - 16})`} fill="none" stroke="#0a2b5c" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M0 10 L28 0 L56 10 L28 20 Z" />
        <path d="M12 15 V26 Q28 33 44 26 V15" />
        <path d="M56 10 V24" stroke="#b8892c" />
        <circle cx="56" cy="26" r="2" fill="#b8892c" stroke="none" />
      </g>
    </svg>
  );
}

export default function StudyAbroadIllustration({ className }: { className?: string }) {
  const ref = useRef<HTMLElement>(null);
  // Visible par défaut (pré-rendu, navigateurs sans IntersectionObserver) ; masqué seulement après montage si hors écran.
  const [drawn, setDrawn] = useState<"idle" | "false" | "true">("idle");

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      setDrawn("true");
      return;
    }
    setDrawn("false");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setDrawn("true");
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <figure
      ref={ref}
      className={`route-sketch ${className ?? ""}`}
      data-drawn={drawn === "idle" ? undefined : drawn}
      data-testid="study-route-sketch"
    >
      <RouteMap layout={WIDE} className="hidden h-auto w-full sm:block" titleId="study-route-title-wide" />
      <RouteMap layout={COMPACT} className="block h-auto w-full sm:hidden" titleId="study-route-title-compact" />
      <figcaption className="route-sketch__caption">
        Exemples de destinations d'études fréquentes depuis Yaoundé. Chaque établissement fixe ses propres conditions
        d'admission ; le visa reste décidé par les autorités du pays.
      </figcaption>
    </figure>
  );
}
