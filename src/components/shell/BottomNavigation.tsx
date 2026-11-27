import { BarChart2, Clock, MapPin } from 'lucide-react';
import {
  PRIMARY_DESTINATIONS,
  type PrimaryDestination,
} from '../../types/navigation';

export interface BottomNavigationProps {
  activeDestination: PrimaryDestination;
  onSelectDestination: (destination: PrimaryDestination) => void;
}

const DESTINATION_ICONS = {
  map: MapPin,
  analytics: BarChart2,
  session: Clock,
} as const;

export function BottomNavigation({
  activeDestination,
  onSelectDestination,
}: BottomNavigationProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="grid w-full shrink-0 grid-cols-3 items-center gap-1 px-2 pt-1 pb-2"
    >
      {PRIMARY_DESTINATIONS.map((item) => {
        const Icon = DESTINATION_ICONS[item.id];
        const isActive = item.id === activeDestination;

        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectDestination(item.id)}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-full px-2 py-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
              isActive
                ? 'bg-[#3C4043] text-[#E8EAED]'
                : 'bg-transparent text-[rgba(232,234,237,0.72)] hover:text-[#E8EAED]'
            }`}
          >
            {item.id === 'map' && isActive ? (
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0"
                aria-hidden="true"
              >
                <path
                  d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
                  fill="#E8EAED"
                />
                <circle cx="12" cy="9" r="2.5" fill="#3C4043" />
              </svg>
            ) : item.id === 'session' && isActive ? (
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9.5" fill="#E8EAED" />
                <path
                  d="M12 7v5l3.25 1.95"
                  stroke="#3C4043"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
            ) : (
              <Icon
                className="h-5 w-5 shrink-0"
                strokeWidth={isActive ? 2.2 : 1.85}
              />
            )}
            <span className="text-[11px] font-medium leading-none tracking-[0.01em] whitespace-nowrap">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
