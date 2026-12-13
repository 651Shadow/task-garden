window.TaskGardenPlants = (() => {
  'use strict';

  const CATALOG = {
    sunflower: {
      label: 'Sunflower',
      body: `
        <path d="M50 80 L50 44" stroke="#2F6F4E" stroke-width="5" stroke-linecap="round"/>
        <path d="M50 66 C38 62 34 52 38 48 C46 50 50 58 50 66 Z" fill="#4E9A6F"/>
        <path d="M50 60 C62 56 66 46 62 42 C54 44 50 52 50 60 Z" fill="#3B825B"/>
        <g transform="translate(50 32)">
          <ellipse cx="0" cy="-16" rx="5.5" ry="11" fill="#F5B82E"/>
          <ellipse cx="0" cy="16" rx="5.5" ry="11" fill="#F5B82E"/>
          <ellipse cx="-16" cy="0" rx="11" ry="5.5" fill="#F5B82E"/>
          <ellipse cx="16" cy="0" rx="11" ry="5.5" fill="#F5B82E"/>
          <ellipse cx="-11" cy="-11" rx="5.5" ry="10" transform="rotate(-45 -11 -11)" fill="#FACC15"/>
          <ellipse cx="11" cy="-11" rx="5.5" ry="10" transform="rotate(45 11 -11)" fill="#FACC15"/>
          <ellipse cx="-11" cy="11" rx="5.5" ry="10" transform="rotate(45 -11 11)" fill="#FACC15"/>
          <ellipse cx="11" cy="11" rx="5.5" ry="10" transform="rotate(-45 11 11)" fill="#FACC15"/>
          <circle cx="0" cy="0" r="10.5" fill="#6B3E26"/>
          <circle cx="-3" cy="-2" r="1.5" fill="#A46B47"/>
          <circle cx="3" cy="2" r="1.5" fill="#A46B47"/>
          <circle cx="2" cy="-3" r="1.2" fill="#A46B47"/>
        </g>
        <path d="M31 78 H69 L63 104 H37 Z" fill="#C86D51"/>
        <rect x="27" y="74" width="46" height="8" rx="3" fill="#D97E62"/>`
    },
    lavender: {
      label: 'Lavender',
      body: `
        <path d="M50 78 L50 30 M50 78 L36 38 M50 78 L64 38" stroke="#3E7C59" stroke-width="3.5" stroke-linecap="round"/>
        <g fill="#8B5CF6">
          <ellipse cx="50" cy="22" rx="4.5" ry="6"/>
          <ellipse cx="46" cy="30" rx="4" ry="5"/>
          <ellipse cx="54" cy="30" rx="4" ry="5"/>
          <ellipse cx="46" cy="39" rx="4" ry="5"/>
          <ellipse cx="54" cy="39" rx="4" ry="5"/>
        </g>
        <g fill="#A78BFA">
          <ellipse cx="35" cy="32" rx="3.8" ry="5"/>
          <ellipse cx="33" cy="41" rx="3.5" ry="4.8"/>
          <ellipse cx="39" cy="43" rx="3.5" ry="4.5"/>
          <ellipse cx="65" cy="32" rx="3.8" ry="5"/>
          <ellipse cx="67" cy="41" rx="3.5" ry="4.8"/>
          <ellipse cx="61" cy="43" rx="3.5" ry="4.5"/>
        </g>
        <path d="M31 78 H69 L63 104 H37 Z" fill="#B96B5A"/>
        <rect x="27" y="74" width="46" height="8" rx="3" fill="#CE7F6E"/>`
    },
    tulip: {
      label: 'Tulip',
      body: `
        <path d="M50 78 L50 42" stroke="#2F6F4E" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M49 74 C36 68 31 54 35 45 C42 52 46 62 49 74 Z" fill="#4E9A6F"/>
        <path d="M51 74 C64 68 69 54 65 45 C58 52 54 62 51 74 Z" fill="#3A805A"/>
        <path d="M35 34 C35 48 42 52 50 52 C58 52 65 48 65 34 C62 24 56 20 50 28 C44 20 38 24 35 34 Z" fill="#E11D48"/>
        <path d="M43 32 C43 44 46 50 50 50 C54 50 57 44 57 32 C55 21 50 18 50 18 C50 18 45 21 43 32 Z" fill="#FB7185"/>
        <path d="M31 78 H69 L63 104 H37 Z" fill="#C86D51"/>
        <rect x="27" y="74" width="46" height="8" rx="3" fill="#D97E62"/>`
    },
    fern: {
      label: 'Emerald Fern',
      body: `
        <path d="M50 78 C48 56 36 40 24 32" stroke="#234E3D" stroke-width="3.2" fill="none" stroke-linecap="round"/>
        <path d="M50 78 C52 56 64 40 76 32" stroke="#234E3D" stroke-width="3.2" fill="none" stroke-linecap="round"/>
        <path d="M50 78 C50 54 50 34 50 20" stroke="#2D6A4F" stroke-width="3.2" fill="none" stroke-linecap="round"/>
        <g fill="#40916C">
          <ellipse cx="38" cy="54" rx="9" ry="4" transform="rotate(-30 38 54)"/>
          <ellipse cx="31" cy="43" rx="8" ry="3.5" transform="rotate(-25 31 43)"/>
          <ellipse cx="62" cy="54" rx="9" ry="4" transform="rotate(30 62 54)"/>
          <ellipse cx="69" cy="43" rx="8" ry="3.5" transform="rotate(25 69 43)"/>
        </g>
        <g fill="#52B788">
          <ellipse cx="44" cy="40" rx="8" ry="3.5" transform="rotate(-20 44 40)"/>
          <ellipse cx="56" cy="40" rx="8" ry="3.5" transform="rotate(20 56 40)"/>
          <ellipse cx="45" cy="29" rx="7" ry="3.2" transform="rotate(-18 45 29)"/>
          <ellipse cx="55" cy="29" rx="7" ry="3.2" transform="rotate(18 55 29)"/>
          <circle cx="50" cy="20" r="4"/>
        </g>
        <path d="M31 78 H69 L63 104 H37 Z" fill="#B56248"/>
        <rect x="27" y="74" width="46" height="8" rx="3" fill="#CC775C"/>`
    },
    bonsai: {
      label: 'Blossom Bonsai',
      body: `
        <path d="M50 80 C49 67 42 62 45 50 C48 41 56 42 54 33" stroke="#6B4423" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path d="M46 56 C38 54 34 49 32 45" stroke="#6B4423" stroke-width="4.5" fill="none" stroke-linecap="round"/>
        <circle cx="32" cy="42" r="11" fill="#F472B6"/>
        <circle cx="54" cy="30" r="14" fill="#F9A8D4"/>
        <circle cx="67" cy="38" r="11" fill="#F472B6"/>
        <circle cx="44" cy="34" r="10" fill="#FBCFE8"/>
        <circle cx="52" cy="27" r="3" fill="#FFF1F2"/>
        <circle cx="63" cy="36" r="2.5" fill="#FFF1F2"/>
        <rect x="24" y="78" width="52" height="19" rx="5" fill="#5C4033"/>
        <rect x="21" y="75" width="58" height="6" rx="3" fill="#735343"/>`
    },
    cactus: {
      label: 'Desert Cactus',
      body: `
        <rect x="41" y="28" width="18" height="50" rx="9" fill="#2F855A"/>
        <path d="M41 54 H32 C28 54 27 51 27 47 V40" stroke="#2F855A" stroke-width="9" fill="none" stroke-linecap="round"/>
        <path d="M59 46 H68 C72 46 73 43 73 39 V34" stroke="#38A169" stroke-width="9" fill="none" stroke-linecap="round"/>
        <circle cx="50" cy="25" r="5" fill="#F59E0B"/>
        <circle cx="46" cy="26" r="3.5" fill="#FBBF24"/>
        <circle cx="54" cy="26" r="3.5" fill="#FBBF24"/>
        <path d="M31 78 H69 L63 104 H37 Z" fill="#D27A58"/>
        <rect x="27" y="74" width="46" height="8" rx="3" fill="#E38D6B"/>`
    }
  };

  function get(type) {
    return CATALOG[type] || CATALOG.sunflower;
  }

  function svg(type, size = 74) {
    return `<svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">${get(type).body}</svg>`;
  }

  return {
    getLabel: (type) => get(type).label,
    svg,
    count: Object.keys(CATALOG).length
  };
})();
