/** Porta in vista e mette a fuoco il campo (o il suo primo controllo interattivo) con questo id. */
export function vaiAlCampo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  const focusable = el.matches("input,textarea,select,button")
    ? (el as HTMLElement)
    : el.querySelector<HTMLElement>("input,textarea,select,button");
  focusable?.focus({ preventScroll: true });
}
