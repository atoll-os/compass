export const CSS = `
compass-dial { border-radius: 24px; }
compass-dial:focus:focus-visible { outline: 2px solid var(--accent-color); outline-offset: -2px; }
.compass-degrees { font-size: 44pt; font-weight: 300; font-feature-settings: "tnum"; min-height: 0; }
.compass-point { font-size: 26pt; font-weight: 700; }
.compass-unknown { min-height: 44pt; }
.compass-touch > toggle { min-height: 44px; }
/* with their padding of 10 and 5 px both are 44 px high */
button.pill.compass-touch { min-height: 24px; }
button.compass-touch { min-height: 34px; }
`;
