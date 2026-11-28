/** Cifra con su unidad: «120 o 125.00 m²», o «120 m² o 0.0125 ha» si cada valor lleva la suya. */
export function Valor({ parts, sharedUnit = "" }: { parts: { num: string; unit: string }[]; sharedUnit?: string }) {
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 ? <em> o </em> : null}
          {p.num}
          {p.unit ? <em> {p.unit}</em> : null}
        </span>
      ))}
      {sharedUnit ? <em> {sharedUnit}</em> : null}
    </>
  );
}
