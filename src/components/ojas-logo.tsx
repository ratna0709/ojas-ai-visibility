/** OJAS compass-wave brand mark. */
export function OjasMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/ojas-mark.png" alt="OJAS" className={`${className} shrink-0 rounded-full object-cover`} />
  );
}
