// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { startDomTranslator } from "../client/src/i18n/domTranslator";
import { DynamicFormSections } from "@/components/DynamicFormSections";
import { DynamicDocumentsHint, DynamicProjectChoice } from "@/components/DynamicProjectChoice";
import { resolveDynamicForm } from "@shared/dynamicForm";

(globalThis as any).React = React;

const dictionary = new Map(Object.entries(JSON.parse(readFileSync(resolve(process.cwd(), "client/src/i18n/frToEn.json"), "utf8")) as Record<string, string>));
const settle = () => new Promise((done) => setTimeout(done, 80));
const FRENCH_WORDS = /\b(votre|vous|pour|avec|dans|déjà|aucun|aucune|oui|non|niveau|langue|pays|lettre|offre|employeur|établissement|diplôme|études|séjour)\b/i;
let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; cleanup(); });

const noop = () => undefined;
function renderForm(country: string, projectType: "etudes" | "travail" | "immigration" | "tourisme", programId: string, domainId = "") {
  const form = resolveDynamicForm({ country, projectType, programId, domainId: domainId || null });
  const values = Object.fromEntries(form.sections.flatMap((section) => section.fields).map((field) => [field.key, ""]));
  render(<div>
    <DynamicProjectChoice form={form} projectKind={projectType} programId={form.program.id} domainId={domainId} onKind={noop} onProgram={noop} onDomain={noop} />
    <DynamicFormSections sections={form.sections} values={values} onChange={noop} />
    <DynamicDocumentsHint form={form} />
  </div>);
}

function frenchLeftovers(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const leftovers: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? "").trim();
    if (text && FRENCH_WORDS.test(text)) leftovers.push(text);
  }
  for (const element of Array.from(document.querySelectorAll("[placeholder]"))) {
    const text = element.getAttribute("placeholder") ?? "";
    if (FRENCH_WORDS.test(text)) leftovers.push(`placeholder: ${text}`);
  }
  return leftovers;
}

async function visibleTextInEnglish(): Promise<string[]> {
  stop = startDomTranslator({ dictionary });
  await settle();
  return frenchLeftovers();
}

describe("formulaire d'évaluation affiché en anglais", () => {
  it.each([
    ["Canada", "etudes", "etudes-cursus", ""],
    ["Canada", "immigration", "immigration-points", ""],
    ["Allemagne", "travail", "travail-employeur", "sante"],
    ["Qatar", "travail", "travail-employeur", "btp"],
    ["Royaume-Uni", "etudes", "etudes-cursus", ""],
    ["France", "tourisme", "tourisme-tourisme", ""],
  ] as const)("%s — %s : aucune question, aide ou choix ne reste en français", async (country, kind, programId, domainId) => {
    renderForm(country, kind, programId, domainId);
    // Le contrôle voit bien le français avant traduction…
    expect(frenchLeftovers().length).toBeGreaterThan(5);
    // …et plus rien après.
    expect(await visibleTextInEnglish()).toEqual([]);
  });
});
