import { STATIC_SATELLITE_IMAGE } from '../../data/mapVisualConfig';

export function MapCanvas() {
  return (
    <div
      aria-label="Geographic map background"
      className="fixed inset-0 z-0 overflow-hidden bg-[var(--clipmax-bg-main)]"
    >
      <img
        src={STATIC_SATELLITE_IMAGE.src}
        alt={STATIC_SATELLITE_IMAGE.alt}
        draggable={false}
        className="pointer-events-none h-full w-full select-none object-cover object-center"
      />
    </div>
  );
}
