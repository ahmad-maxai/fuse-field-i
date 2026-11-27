import { STATIC_SATELLITE_IMAGE } from '../../data/mapVisualConfig';

export interface MapCanvasProps {
  dimmed?: boolean;
}

export function MapCanvas({ dimmed = false }: MapCanvasProps) {
  return (
    <div
      aria-label="Geographic map background"
      className="fixed inset-0 z-0 overflow-hidden bg-[#202124]"
    >
      <img
        src={STATIC_SATELLITE_IMAGE.src}
        alt={STATIC_SATELLITE_IMAGE.alt}
        draggable={false}
        className={`h-full w-full object-cover object-center select-none pointer-events-none transition-opacity duration-200 ${
          dimmed ? 'opacity-80' : 'opacity-100'
        }`}
      />
    </div>
  );
}
