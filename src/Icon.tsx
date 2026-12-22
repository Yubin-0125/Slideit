const paths = {
  folder:
    "M2.5 7.5v-2a1.5 1.5 0 0 1 1.5-1.5h5l2.3 2.6H20a1.5 1.5 0 0 1 1.5 1.5V18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V7.5Zm0 2h19",
  spark:
    "M10 3c.95 6.5 2.5 8 8 9-5.5 1-7.05 2.5-8 9-1-6.5-2.5-8-8-9 5.5-1 7-2.5 8-9Zm9-2v6m-3-3h6m-2 13v4m-2-2h4",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
  lock: "M6 10V8a6 6 0 0 1 12 0v2M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm7 4v3",
  note: "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5h8m-8 4h8m-8 4h5",
  palette:
    "M12 2a10 10 0 1 0 0 20c1.7 0 2.5-1.5 1.8-2.8-1-2-.3-3.7 2.3-3.7H18c2.8 0 4-2.2 4-4.5 0-5-4.7-9-10-9Zm-5.5 9v.3m3-4.7v.3m5.5-.3v.3m3.1 3.2v.3",
  picture:
    "M3 8V6a2 2 0 0 1 2-2h10M3 8v10a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6M3.5 17l5-5 3.5 3.5 2-2 6 5.5M19 2v6m-3-3h6M10 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  alert: "M12 8v5m0 3v.3M12 2a10 10 0 1 0 .01 0",
  back: "M20 12H4m7-7-7 7 7 7",
  clock: "M12 7v5l4 2M12 2a10 10 0 1 0 .01 0",
  wide: "M3.5 5h17A1.5 1.5 0 0 1 22 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 17.5v-11A1.5 1.5 0 0 1 3.5 5Z",

  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5",
  download: "M12 3v13m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  slides: "M3 4h18v16H3zM9 4v16",
  screen: "M3 5h18v14H3z",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  text: "M5 7V4h14v3M12 4v16m-4 0h8",
  image:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm-2 15 6-6 4 4 3-3 5 5M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  shape: "M4 4h16v16H4z",
  line: "M3 19 21 5",
  arrow: "M3 18 20 5M10 5h10v10",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  fit: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 9h8v6H8z",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6",
  close: "M5 5l14 14M5 19 19 5",
  file: "M6 2h8l5 5v15H5V2Zm8 0v6h5M9 12h6M9 16h5",
  play: "M6 4l14 8-14 8z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export function Icon({
  name,
  size = 17,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
