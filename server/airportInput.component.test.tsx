// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as any).React = React;

import { AirportInput } from "@/components/AirportInput";
import { airportLabel } from "@shared/airports";

afterEach(cleanup);

const onChange = vi.fn();
const onPending = vi.fn();
function Field() {
  const [code, setCode] = useState("CDG");
  return <AirportInput label="Arrivée" value={airportLabel(code)} onChange={(iata) => { onChange(iata); setCode(iata); }} onPendingChange={onPending} placeholder="Ville, pays ou code IATA" />;
}
const setup = () => {
  onChange.mockClear();
  onPending.mockClear();
  render(<Field />);
  const input = screen.getByRole("combobox", { name: "Arrivée" }) as HTMLInputElement;
  fireEvent.focus(input);
  return { input, type: (value: string) => fireEvent.change(input, { target: { value } }) };
};

describe("champ ville / aéroport", () => {
  it("propose des villes avant la saisie, puis choisit au clic", () => {
    const { input, type } = setup();
    expect(screen.getByText("Villes souvent demandées")).toBeTruthy();
    type("rwanda");
    fireEvent.click(screen.getByText("Kigali, Rwanda (RW)"));
    expect(onChange).toHaveBeenCalledWith("KGL");
    expect(input.value).toBe("Kigali (KGL)");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("clavier : flèches et Entrée", () => {
    const { input, type } = setup();
    type("cameroun");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("Douala (DLA)");
  });

  it("une ville écrite en entier est retenue en quittant le champ, sans clic", () => {
    const { input, type } = setup();
    type("bruxelles");
    fireEvent.blur(input);
    expect(input.value).toBe("Bruxelles (BRU)");
  });

  it("une saisie incomplète n'est pas remplacée en silence : elle est signalée et bloque la recherche", () => {
    const { input, type } = setup();
    type("mar");
    fireEvent.blur(input);
    expect(input.value).toBe("mar");
    expect(onChange).not.toHaveBeenCalled();
    expect(onPending).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("alert").textContent).toContain("Choisissez une ville");
    fireEvent.focus(input);
    type("");
    fireEvent.blur(input);
    expect(input.value).toBe("Paris (CDG)");
    expect(onPending).toHaveBeenLastCalledWith(false);
  });

  it("un code IATA absent du référentiel reste cherchable ; un texte inconnu est expliqué", () => {
    const { input, type } = setup();
    type("qqq");
    fireEvent.click(screen.getByText("Chercher avec ce code IATA"));
    expect(onChange).toHaveBeenCalledWith("QQQ");
    fireEvent.focus(input);
    type("zzzzzz");
    expect(screen.getByText(/Aucun aéroport trouvé/)).toBeTruthy();
  });
});
