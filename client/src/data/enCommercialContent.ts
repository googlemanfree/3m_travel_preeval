import { TARIFS_FEE_EXAMPLES } from "@/data/pageEnrichment";

/** Libellés anglais des fourchettes : les montants viennent de TARIFS_FEE_EXAMPLES (source unique, jamais recopiés). */
const EN_FEE_TEXT: Record<string, { label: string; detail: string; note: string }> = {
  "e-Visa / court séjour simple": {
    label: "e-Visa / simple short stay",
    detail: "Opening of the file, preparation and guided submission. Typical for an e-Visa or a low-complexity short-stay visa.",
    note: "Indicative fees depending on your profile; written quote before any commitment.",
  },
  "Visa Schengen / études Europe": {
    label: "Schengen visa / studies in Europe",
    detail: "Support fees (checklist, review, agreement, follow-up). Consular fees, biometrics and translations are not included.",
    note: "Indicative fees depending on your profile; written quote before any commitment.",
  },
  "Canada études": {
    label: "Canada – studies",
    detail: "A denser file (documents, timeline, longer follow-up). The quote sets the scope and the payment option.",
    note: "Depending on profile and programme.",
  },
  "Canada travail": {
    label: "Canada – work",
    detail: "A denser file (documents, timeline, longer follow-up). The quote sets the scope and the payment option.",
    note: "Depending on profile and programme.",
  },
};

export const EN_FEE_EXAMPLES = TARIFS_FEE_EXAMPLES.map((example) => ({
  range: example.range,
  ...(EN_FEE_TEXT[example.label] ?? { label: example.label, detail: "", note: "" }),
}));

export const EN_PAYMENT_STEPS = [
  { title: "Free assessment", text: "No payment is required to receive a first indication." },
  { title: "Written quote and scope", text: "Fees and the third-party costs already known are set out in writing." },
  { title: "Agreement signed first", text: "You sign the agreement before any first payment." },
  { title: "Official channels only", text: "You pay through official 3M channels only (online or at the office) and receive a receipt." },
  { title: "Processing and follow-up", text: "Your file is processed and followed in your personal space, within the scope you paid for." },
];

export const EN_THIRD_PARTY_COSTS = [
  "Consular and visa fees, biometrics, translations and tuition are charged by third parties, not by the agency.",
  "These amounts follow the rules of the organisations concerned and are not presumed refundable by 3M.",
  "No result is guaranteed: decisions belong to the authorities, schools and employers concerned.",
];
