const PATHS = {
  chevron: "M9 5l7 7-7 7",
  minus: "M5 12h14",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  today: "M5 4h14v16H5zM9 12.5l2.2 2.2L15.5 10",
  plans: "M5 4v16M5 6h13M5 12h8M5 18h11",
  review: "M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z",
  settings: "M4 8h7M17 8h3M4 16h3M13 16h7M11 5.5v5M17 5.5v5M7 13.5v5M13 13.5v5",
};

type IconProps = { name: keyof typeof PATHS; size?: number; weight?: number };

/** A line drawing. Always decoration: the button or link around it carries the words. */
export const Icon = ({ name, size = 24, weight = 2.5 }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={weight}
    aria-hidden="true"
  >
    <path d={PATHS[name]} />
  </svg>
);
