import { StepEscales } from '@/components/StepEscales';
import '@/styles/carnetSerie36.css';

interface Step {
  id: string;
  label: string;
  description?: string;
}

interface FormProgressBarProps {
  steps: Step[];
  currentStep: number;
}

/** Étapes de la demande e-Visa : mêmes escales que le rendez-vous et l'assurance, avec la consigne de l'étape en cours. */
export function FormProgressBar({ steps, currentStep }: FormProgressBarProps) {
  const description = steps[currentStep]?.description;
  return (
    <div className="mb-8">
      <StepEscales steps={steps.map((step) => step.label)} current={currentStep + 1} label={`Étape ${currentStep + 1} sur ${steps.length}`} />
      {description && <p className="field-note mt-5 rounded-lg p-4 text-sm">{description}</p>}
    </div>
  );
}
