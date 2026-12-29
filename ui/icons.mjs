const paths={
  plus:'M12 5v14M5 12h14',
  close:'m6 6 12 12M6 18 18 6',
  down:'m6 9 6 6 6-6',
  right:'m9 5 7 7-7 7',
  left:'m15 5-7 7 7 7',
  up:'M12 19V5m-6 6 6-6 6 6',
  open:'M3 18v-13h6l2 3h10v3M3 19l3-8h16l-3 8z',
  download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  box:'M12 2 2.8 7.2V17L12 22l9.2-5V7.2L12 2ZM3 7l9 5 9-5M12 12v10',
  plan:'M3 3h18v18H3zM3 15h6m3 0h9M14 3v8m0 4v6',
  camera:'M3 7h5l2-3h4l2 3h5v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  history:'M4 5v5h5M4 10a8.5 8.5 0 1 1 .8 6M12 7v5l4 2',
  search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l5 5',
  check:'m4.5 12 5 5 10-10',
  alert:'M12 3 2 20h20L12 3ZM12 9v4m0 3v.1',
  pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  reply:'M4 4h16v12h-9l-6 4v-4H4Z',
  compare:'M3 5h7v14H3zM14 5h7v14h-7z',
  details:'M5 6h14M5 12h14M5 18h14',
  paper:'M5 3h10l4 4v14H5zM14 3v6h5M9 12h6m-6 4h5',
  device:'M4 4h16v12H4zM9 20h6M8 10l3 3 5-6',
  filter:'M4 7h6m4 0h6M10 5v4M4 17h10m4 0h2m-5-2v4',
  edit:'m4 15 12-12 5 5L9 20l-6 1 1-6ZM14 6l5 5',
  reset:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  zoom:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l5 5M7 10.5h7M10.5 7v7',
  minus:'M5 12h14',
  focus:'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  archive:'M4 8h16v12H4zM3 4h18v4H3zM9 12h6'
};
export const icon=(name,size=18)=>`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"
  fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="${paths[name]}"/></svg>`;

export const logo=`<svg width="34" height="36" viewBox="0 0 34 36" aria-hidden="true">
  <path fill="#72dfc3" d="M17 0 33 9 17 18 1 9Z"/>
  <path fill="#32aa9c" d="M1 13 15 21V36L1 28Z"/>
  <path fill="#fff" d="M33 13 19 21V36L33 28V23L23 29V24L33 18Z"/>
</svg>`;
