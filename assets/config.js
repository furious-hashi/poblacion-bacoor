/* =========================================================================
   Barangay Poblacion, City of Bacoor — Configuration & Fallback Data
   Edit SHEET_URLS, REPORT_API_URL, ALLOWED_POSTER_HASHES, or fallback data
   here without touching the rest of the application.
   ========================================================================= */

/* =========================================================================
   0. PUBLISHED GOOGLE SHEET CSV LINKS (ONE TAB PER SECTION)
   -------------------------------------------------------------------------
   Each entry fetches its published CSV tab on page load. If any tab fails
   to load or has no rows yet, that section automatically falls back to
   BARANGAY_CONFIG below and shows a small "Offline data" note.
   ========================================================================= */
const SHEET_URLS = {
  announcementsForm: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1545734073&single=true&output=csv",
  Settings: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1977385558&single=true&output=csv",
  Announcements: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=0&single=true&output=csv",
  Hotlines: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=2088998076&single=true&output=csv",
  Officials: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1500684235&single=true&output=csv",
  Projects: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1487313536&single=true&output=csv",
  Services: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1672043345&single=true&output=csv",
  Facilities: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1938222725&single=true&output=csv",
  Programs: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=410382489&single=true&output=csv",
  Events: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=730890618&single=true&output=csv",
  Downloads: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQqoUFiOVsDQIXHvU2TkDS8AOz2FvzMy9RauxdFErwVyrmWw6slCIHpUN0wDMtE8eFIz496sK4nRXaS/pub?gid=1929322252&single=true&output=csv",
  /* Optional tabs — paste published Google Sheet CSV URLs once created */
  Transparency: "",
  Evacuation: "",
  Charter: "",
  Ordinances: "",
  GarbageSchedule: "",
  Puroks: "",
  TicketStatus: ""
};

/* Optional Google Apps Script Web App URL for live Concern Reporting & Ticket Lookup.
   Deploy google-apps-script/ConcernDesk.gs and paste its Web App URL here (or set
   report_api_url in your Settings sheet tab). Leave blank for offline/preview mode. */
const REPORT_API_URL = "";

/* PRIVACY-SAFE ANNOUNCEMENTS POSTING:
   Recommended: Publish a filtered Google Sheet tab (using =FILTER or =QUERY)
   that already checks staff emails and OMITS the Email Address column. When no
   email column is present in the CSV, rows are shown automatically.
   Legacy fallback: If publishing raw Form Responses (with Email Address),
   emails are verified against SHA-256 hashes below so staff emails are never
   exposed in plaintext HTML source code. */
const ALLOWED_POSTER_HASHES = [
  "8115e95aeb72a02787f1e56191e72f417eb836a1316e4b1b1bc7427b86a05222"
];
const ALLOWED_POSTERS = [];

/* =========================================================================
   1. CENTRALIZED BARANGAY CONFIGURATION (OFFLINE FALLBACK DATA)
   -------------------------------------------------------------------------
   Used automatically whenever a SHEET_URLS tab is blank, empty, or fails to
   load. Live Google Sheet values override these automatically on page load.
   ========================================================================= */
const BARANGAY_CONFIG = {
  barangayName: "Barangay Poblacion",
  cityProvince: "City of Bacoor, Cavite",
  region: "CALABARZON, Philippines",
  sealUrl: "./assets/seal.png",
  reportApiUrl: REPORT_API_URL,
  officialBanner: {
    fil: "",
    en: ""
  },
  officialBannerAlert: false,
  /* Live Weather / Disaster Emergency Alert Banner (controlled via Settings tab)
     level: "normal" (hidden) | "advisory" | "flood_watch" | "signal_1" | "signal_2" | "signal_3" | "evacuation" */
  emergencyAlert: {
    level: "normal",
    title: { fil: "", en: "" },
    message: { fil: "", en: "" },
    source: "",
    updated: ""
  },
  /* Live Open/Closed Barangay Hall Schedule (computed in Asia/Manila PH Time) */
  hallSchedule: {
    openDays: [1, 2, 3, 4, 5], /* 0=Sun, 1=Mon ... 6=Sat */
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    holidayDates: [] /* Optional YYYY-MM-DD holiday list via Settings key holiday_dates */
  },
  /* Data Protection Officer (RA 10173) & FOI / ARTA Contact — set verified details via Settings tab */
  dpo: {
    name: "Office of the Barangay Secretary (Designated DPO)",
    email: "",
    phone: ""
  },
  /* Populated automatically from the latest real announcement timestamp (or Settings last_updated) */
  lastUpdated: { fil: "", en: "" },

  /* --- Barangay Hall Contact & Office Hours (set verified hotline, email & address via Settings tab or here) --- */
  hall: {
    address: {
      fil: "Barangay Poblacion, City of Bacoor, Cavite",
      en: "Barangay Poblacion, City of Bacoor, Cavite"
    },
    hotlineDisplay: "",
    hotlineTel: "",
    email: "",
    officeHours: {
      fil: "Lunes–Biyernes, 8:00 AM – 5:00 PM",
      en: "Monday–Friday, 8:00 AM – 5:00 PM"
    },
    holidayNote: {
      fil: "Sarado tuwing Sabado, Linggo, at mga opisyal na Pista Opisyal (maliban sa 24/7 Barangay Tanod at Emergency Desk).",
      en: "Closed on Saturdays, Sundays, and official public holidays (except 24/7 Barangay Tanod and Emergency Desk)."
    },
    facebookName: "Barangay Poblacion, City of Bacoor",
    facebookUrl: "https://www.facebook.com/BarangayPoblacionCityofBacoor",
    /* Paste a Google Maps iframe embed URL (https://www.google.com/maps/embed?pb=...) here or via Settings tab */
    mapEmbedUrl: "",
    /* Verified Google Maps pin / directions link */
    mapDirectionsUrl: "https://share.google/ZgUOsXINM9U5HSSoD",
    evacuationMapEmbedUrl: "",
    evacuationMapDirectionsUrl: ""
  },

  /* --- Latest Announcements (Loaded live from Announcements / announcementsForm Sheet tab) --- */
  announcements: [],

  /* --- Emergency Hotlines (Only verified national 911 in fallback; Barangay hotlines load from Hotlines Sheet tab) --- */
  hotlines: [
    {
      id: "hl-911",
      isRealNational: true,
      name: { fil: "National Emergency Hotline", en: "National Emergency Hotline" },
      desc: { fil: "Pambansang emergency para sa pulis, bumbero, at ambulansya (24/7)", en: "Nationwide police, fire, and medical emergency dispatch (24/7)" },
      display: "911",
      tel: "911"
    }
  ],

  /* --- Disaster Safety Guides --- */
  safetyGuides: {
    typhoon: {
      label: { fil: "Bagyo", en: "Typhoons" },
      before: {
        fil: [
          "Maghanda ng Go-Bag: inuming tubig, delata, flashlight, gamot, at kopya ng mahahalagang ID.",
          "I-charge ang cellphone at powerbank; makinig sa opisyal na ulat ng PAGASA.",
          "Siguraduhing matibay ang bubong at malinis ang alulod at kanal."
        ],
        en: [
          "Prepare an emergency Go-Bag: drinking water, ready-to-eat food, flashlight, medicine, and IDs.",
          "Fully charge phones and power banks; follow official PAGASA bulletins.",
          "Secure loose roofing and clear roof gutters and street drains."
        ]
      },
      during: {
        fil: [
          "Manatili sa loob ng matibay na bahay at lumayo sa mga bintanang salamin.",
          "Patayin ang main breaker kung may panganib ng pagbaha sa loob ng bahay.",
          "Sumunod agad kung may abiso ng pre-emptive evacuation mula sa Barangay Tanod."
        ],
        en: [
          "Stay indoors inside a sturdy shelter and keep away from glass windows.",
          "Switch off the main electrical breaker if floodwater threatens to enter.",
          "Evacuate promptly when Barangay Tanod or CDRRMO issues a pre-emptive order."
        ]
      },
      after: {
        fil: [
          "Iwasan ang mga nakalawit na kawad ng kuryente at sirang poste.",
          "Suriin ang tubig na iinumin at linisin ang paligid upang maiwasan ang sakit.",
          "I-report ang pinsala o nabuwal na puno sa Barangay Hall."
        ],
        en: [
          "Stay clear of downed power lines and damaged utility poles.",
          "Ensure drinking water is safe and clean surroundings to prevent illness.",
          "Report fallen trees or structural hazards to the Barangay Hall."
        ]
      }
    },
    flood: {
      label: { fil: "Baha", en: "Floods" },
      before: {
        fil: [
          "Alamin ang pinakamalapit na Evacuation Center sa inyong lugar.",
          "Itaas ang mga appliances, dokumento, at mahahalagang gamit sa mataas na bahagi.",
          "Huwag magtapon ng basura sa kanal upang hindi magbara ang daluyan ng tubig."
        ],
        en: [
          "Know the nearest designated Evacuation Center and safest walking route.",
          "Elevate appliances, electrical cords, and important documents off the floor.",
          "Keep drains clear of garbage to prevent water buildup."
        ]
      },
      during: {
        fil: [
          "Huwag lumusong o tumawid sa rumaragasang tubig-baha.",
          "Lumikas nang maaga kasama ang mga bata, buntis, senior citizens, at PWDs.",
          "Tumawag sa 911 o Barangay Rescue kung na-stranded."
        ],
        en: [
          "Never walk or drive through fast-moving floodwaters.",
          "Evacuate early, prioritizing children, pregnant women, seniors, and PWDs.",
          "Call 911 or Barangay Rescue immediately if trapped."
        ]
      },
      after: {
        fil: [
          "Hugasang mabuti ng malinis na tubig at sabon kung nalubog sa baha (iwas leptospirosis).",
          "Magpa-checkup agad sa Health Center kung may sugat na nababad sa tubig-baha.",
          "Hintayin ang opisyal na abiso bago bumalik sa binahang tahanan."
        ],
        en: [
          "Wash thoroughly with clean water and soap after any floodwater contact (prevent leptospirosis).",
          "Visit the Barangay Health Center immediately if open wounds were exposed to floodwater.",
          "Wait for official clearance before returning to flooded homes."
        ]
      }
    },
    earthquake: {
      label: { fil: "Lindol", en: "Earthquakes" },
      before: {
        fil: [
          "I-secure ang mabibigat na kabinet, TV, at mga nakasabit na gamit sa dingding.",
          "Magtakda ng family meeting point sa labas ng bahay kung magkahiwalay.",
          "Alamin kung nasaan ang gas valve at main electrical switch."
        ],
        en: [
          "Anchor heavy cabinets, shelves, and appliances securely to walls.",
          "Agree on an open-air family meeting point in case communication drops.",
          "Know how to shut off your gas valve and main power breaker."
        ]
      },
      during: {
        fil: [
          "Gawin ang DUCK, COVER, and HOLD sa ilalim ng matibay na mesa.",
          "Lumayo sa mga salamin, malalaking kabinet, at pader na maaaring gumuho.",
          "Kung nasa labas, pumunta sa bukas na espasyo malayo sa mga gusali at kawad."
        ],
        en: [
          "Practice DROP, COVER, and HOLD ON under a sturdy table or desk.",
          "Stay away from glass windows, tall shelves, and outer walls.",
          "If outdoors, move to an open area away from buildings, trees, and power lines."
        ]
      },
      after: {
        fil: [
          "Lumabas nang mahinahon at maging handa sa mga aftershocks.",
          "Suriin kung may tagas ng gas o bitak sa pader bago pumasok muli.",
          "Mag-text sa halip na tumawag maliban sa totoong emergency upang hindi mapuno ang linya."
        ],
        en: [
          "Exit calmly and stay alert for aftershocks.",
          "Check for gas leaks, sparks, and structural cracks before re-entering.",
          "Use text messages for check-ins to keep voice lines open for emergencies."
        ]
      }
    }
  },

  /* --- Evacuation Centers (Loaded live from optional Evacuation Sheet tab) --- */
  evacuationCenters: [],

  /* --- Services & Requirements (Loaded live from Services Sheet tab) --- */
  services: [],

  /* --- Citizen's Charter (Loaded live from optional Charter Sheet tab) --- */
  citizensCharter: [],

  /* --- Community Facilities (Loaded live from Facilities Sheet tab) --- */
  facilities: [],

  /* --- Programs for Residents (Loaded live from Programs Sheet tab) --- */
  programs: [],

  /* --- Barangay Projects (Loaded live from Projects Sheet tab) --- */
  projects: [],

  /* --- Transparency / DILG BFDP (Loaded live from optional Transparency Sheet tab) --- */
  transparency: [],

  /* --- Barangay Officials (Loaded live from Officials Sheet tab) --- */
  officials: [],

  /* --- Upcoming Events (Loaded live from Events Sheet tab) --- */
  events: [],

  /* --- Printable Forms & Downloads (Loaded live from Downloads Sheet tab) --- */
  downloads: [],

  /* --- Barangay Profile, History, Vision & Mission (Loaded live from Settings tab) --- */
  profile: {
    vision: { fil: "", en: "" },
    mission: { fil: "", en: "" },
    history: { fil: "", en: "" },
    facts: {
      cityDistrict: { fil: "City of Bacoor", en: "City of Bacoor" },
      zipCode: "4102",
      purokCount: { fil: "", en: "" },
      fiesta: { fil: "", en: "" }
    }
  },

  /* --- Barangay Ordinances & Resolutions Archive (Loaded live from optional Ordinances Sheet tab) --- */
  ordinances: [],

  /* --- Garbage Collection & Street Sweeping Schedule (Loaded live from optional GarbageSchedule Sheet tab) --- */
  garbageSchedule: [],

  /* --- Purok / Sitio Directory (Loaded live from optional Puroks Sheet tab) --- */
  puroks: [],

  /* --- Katarungang Pambarangay (Lupong Tagapamayapa) Guide --- */
  luponGuide: {
    hours: { fil: "", en: "" },
    feeNote: { fil: "", en: "" },
    steps: [
      {
        step: "1",
        title: { fil: "Paghahain ng Reklamo (Filing of Complaint)", en: "Filing of Complaint (KP Form 7)" },
        desc: {
          fil: "Pumunta sa Lupon Secretary Desk dala ang valid ID at isalaysay nang malinaw ang reklamo laban sa kapwa residente ng barangay.",
          en: "Visit the Lupon Secretary Desk with a valid ID and state the complaint involving a dispute between barangay residents."
        }
      },
      {
        step: "2",
        title: { fil: "Pagpapadala ng Patawag (Issuance of Summons)", en: "Issuance of Summons (Within 3 Days)" },
        desc: {
          fil: "Maglalabas ng opisyal na Summons ang Punong Barangay upang ipatawag ang magkabilang panig sa takdang petsa ng pag-uusap.",
          en: "The Punong Barangay issues an official summons notifying both parties of the scheduled mediation date."
        }
      },
      {
        step: "3",
        title: { fil: "Mediation at Pangkat Conciliation", en: "Mediation & Pangkat Conciliation" },
        desc: {
          fil: "Haharap ang magkabilang panig sa Punong Barangay (hanggang 15 araw) o sa 3-kataong Pangkat ng Tagapagkasundo upang maabot ang mapayapang kasunduan.",
          en: "Both parties meet with the Punong Barangay (up to 15 days) or a 3-member Pangkat ng Tagapagkasundo to reach an amicable settlement."
        }
      },
      {
        step: "4",
        title: { fil: "Kasunduan o Certificate to File Action (CFA)", en: "Amicable Settlement or Certificate to File Action" },
        desc: {
          fil: "Kapag nagkasundo, pipirmahan ang Amicable Settlement. Kung hindi magkasundo pagkatapos ng proseso, mag-iisyu ng CFA para sa korte.",
          en: "If settled, both sides sign a binding Amicable Settlement. If unresolved after conciliation, a Certificate to File Action (CFA) is issued for court filing."
        }
      }
    ]
  },

  /* --- Public Ticket Status Lookup Map (Wired to optional TicketStatus Sheet Tab) --- */
  ticketStatuses: []
};
