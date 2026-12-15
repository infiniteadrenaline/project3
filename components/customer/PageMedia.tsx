export function PageMedia({ src, alt }: { src: string; alt: string }) {
  if (!src) return null;
  return (
    <div className="relative isolate aspect-[21/7] min-h-40 max-h-[360px] overflow-hidden bg-wine-dark">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/10" />
    </div>
  );
}
