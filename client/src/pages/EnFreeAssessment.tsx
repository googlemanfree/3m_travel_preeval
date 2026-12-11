import { useEffect } from "react";
import { SimpleMultiProjectForm } from "@/components/SimpleMultiProjectForm";
import { setPageSeo } from "@/lib/pageSeo";
import { EN_FREE_ASSESSMENT_PATH, EN_FREE_ASSESSMENT_SEO } from "@shared/englishProcedurePages";

/**
 * Évaluation gratuite en anglais (/en/free-assessment) : le même formulaire que l'accueil français (même envoi, sans compte),
 * avec l'interface en anglais. Les pages /en y renvoient au lieu de l'accueil français.
 */
export default function EnFreeAssessment() {
  useEffect(() => {
    setPageSeo({ title: EN_FREE_ASSESSMENT_SEO.title, description: EN_FREE_ASSESSMENT_SEO.description });
    document.documentElement.lang = "en";
  }, []);

  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-blue-50">
      <section id="evaluation-multi" className="section-pad scroll-mt-24" data-testid="en-free-assessment" data-path={EN_FREE_ASSESSMENT_PATH}>
        <div className="mx-auto max-w-4xl px-4">
          <div className="section-head">
            <p className="section-eyebrow mb-2">Free · no account required · reply within 24 working hours</p>
            <h1 className="mb-4 text-3xl font-extrabold text-gray-900 md:text-4xl">{EN_FREE_ASSESSMENT_SEO.heading}</h1>
            <p className="mx-auto max-w-2xl text-gray-600">{EN_FREE_ASSESSMENT_SEO.lead}</p>
          </div>
          <SimpleMultiProjectForm />
          <p className="mt-6 text-center text-sm text-slate-600">
            <a href="/#evaluation-multi" hrefLang="fr" className="font-bold text-blue-700 underline">Version française du formulaire</a>
          </p>
        </div>
      </section>
    </main>
  );
}
