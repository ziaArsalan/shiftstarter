export const PROVINCES = [
  { id: "AB", label: "Alberta" },
  { id: "BC", label: "British Columbia" },
  { id: "MB", label: "Manitoba" },
  { id: "NB", label: "New Brunswick" },
  { id: "NL", label: "Newfoundland & Labrador" },
  { id: "NS", label: "Nova Scotia" },
  { id: "NT", label: "Northwest Territories" },
  { id: "NU", label: "Nunavut" },
  { id: "ON", label: "Ontario" },
  { id: "PE", label: "Prince Edward Island" },
  { id: "QC", label: "Quebec" },
  { id: "SK", label: "Saskatchewan" },
  { id: "YT", label: "Yukon" },
];

export const ROLES = [
  { id: "PHARMACIST", label: "Pharmacist", description: "Licensed pharmacist" },
  { id: "PHARMACY_TECHNICIAN", label: "Pharmacy Technician", description: "Registered pharmacy technician" },
  { id: "PHARMACY_ASSISTANT", label: "Pharmacy Assistant", description: "Pharmacy assistant / clerk" },
  { id: "PHARMACY_STUDENT", label: "Intern / Student", description: "Pharmacy intern or student" },
];

// Bobby's exact skills (p.11) — two groups only: Clinical services + Dispensing & operations
export const SKILLS = [
  { id: "INJECTIONS_VACCINES", label: "Injections / vaccines", group: "Clinical services" },
  { id: "MINOR_AILMENTS", label: "Minor ailments prescribing", group: "Clinical services" },
  { id: "MEDSCHECK", label: "MedsCheck / medication reviews", group: "Clinical services" },
  { id: "DIABETES_CARE", label: "Diabetes care", group: "Clinical services" },
  { id: "SMOKING_CESSATION", label: "Smoking cessation", group: "Clinical services" },
  { id: "BP_SCREENING", label: "Blood pressure screening", group: "Clinical services" },
  { id: "POCT", label: "Point-of-care testing", group: "Clinical services" },
  { id: "TRAVEL_HEALTH", label: "Travel health", group: "Clinical services" },
  { id: "NALOXONE", label: "Naloxone training / dispensing", group: "Clinical services" },
  { id: "ASTHMA_COPD", label: "Asthma / COPD support", group: "Clinical services" },
  { id: "ANTICOAGULATION", label: "Anticoagulation support", group: "Clinical services" },
  { id: "HORMONAL_CONTRACEPTION", label: "Hormonal contraception services", group: "Clinical services" },
  { id: "APA_AB", label: "Additional Prescribing Authorization (AB)", group: "Clinical services" },
  { id: "OPIOID_AGONIST", label: "Opioid agonist therapy support", group: "Clinical services" },
  { id: "COMPOUNDING_NS", label: "Compounding (non-sterile)", group: "Dispensing & operations" },
  { id: "STERILE_COMPOUNDING", label: "Sterile compounding", group: "Dispensing & operations" },
  { id: "METHADONE_OAT", label: "Methadone / OAT dispensing", group: "Dispensing & operations" },
  { id: "BLISTER_COMPLIANCE", label: "Blister packaging / compliance packs", group: "Dispensing & operations" },
  { id: "LTC_RETIREMENT", label: "Long-term care / retirement home", group: "Dispensing & operations" },
  { id: "HOSPITAL_PHARMACY", label: "Hospital pharmacy", group: "Dispensing & operations" },
  { id: "NARCOTICS_CONTROLLED", label: "Narcotics & controlled drugs", group: "Dispensing & operations" },
  { id: "COLD_CHAIN", label: "Cold-chain handling", group: "Dispensing & operations" },
  { id: "INVENTORY_ORDERING", label: "Inventory / ordering", group: "Dispensing & operations" },
  { id: "CENTRAL_FILL", label: "Central fill", group: "Dispensing & operations" },
  { id: "HOME_DELIVERY", label: "Home delivery coordination", group: "Dispensing & operations" },
  { id: "THIRD_PARTY_BILLING", label: "Third-party billing / adjudication", group: "Dispensing & operations" },
];

// Bobby's exact 38 systems (p.12) — A-Z, variants separate, final as listed
export const SOFTWARE = [
  { id: "A_AND_H", label: "A and H" },
  { id: "APPLIED_TECHNOLOGY", label: "Applied Technology" },
  { id: "ASSYST_RX", label: "Assyst Rx" },
  { id: "AUTO_MED", label: "Auto-Med" },
  { id: "CENTRICITY", label: "Centricity" },
  { id: "CERNER_PHARMNET", label: "Cerner/Pharmnet" },
  { id: "CONNEXUS", label: "Connexus" },
  { id: "EPIC", label: "Epic" },
  { id: "EPOS", label: "Epos" },
  { id: "FILLWARE", label: "Fillware" },
  { id: "FLEXIPHARM", label: "Flexipharm (Assyst Rx-F)" },
  { id: "FRONTLINE", label: "Frontline" },
  { id: "HEALTHWATCH", label: "HealthWATCH" },
  { id: "HEALTHWATCH_DELTA", label: "HealthWATCH/Delta (New)" },
  { id: "KROLL", label: "Kroll" },
  { id: "KROLL_PAPERLESS", label: "Kroll (paperless)" },
  { id: "MDS", label: "MDS" },
  { id: "MEDI_TECH", label: "Medi-Tech" },
  { id: "NEXXSYS", label: "Nexxsys" },
  { id: "NURSE", label: "Nurse" },
  { id: "PACMED", label: "Pacmed" },
  { id: "PFX", label: "PFX" },
  { id: "PHARMACLIK_RX", label: "PharmaClik Rx" },
  { id: "PJC", label: "PJC" },
  { id: "PRE_SCRIBE", label: "Pre-Scribe" },
  { id: "PROPEL_PAPERLESS", label: "Propel (paperless)" },
  { id: "PROPEL_RX", label: "Propel Rx" },
  { id: "PROPHARM", label: "Propharm" },
  { id: "RX_ASSIST", label: "Rx-Assist" },
  { id: "RX_3000", label: "Rx/3000" },
  { id: "SCRIPTPRO", label: "ScriptPro" },
  { id: "SIMPLICITY_PLUS", label: "Simplicity Plus (Assyst Rx-S)" },
  { id: "SURESCRIPT", label: "SureScript" },
  { id: "T_REX", label: "T-Rex" },
  { id: "TELUS_RX", label: "Telus Rx" },
  { id: "TRI_COMP", label: "Tri-Comp" },
  { id: "UBIK", label: "Ubik" },
  { id: "WINRX", label: "WinRx (Applied Robotics)" },
];

// Bobby's exact languages (p.12) — most common first, A-Z after, French near top for Quebec
export const LANGUAGES = [
  { id: "ENGLISH", label: "English" },
  { id: "FRENCH", label: "French" },
  { id: "PUNJABI", label: "Punjabi" },
  { id: "HINDI", label: "Hindi" },
  { id: "URDU", label: "Urdu" },
  { id: "GUJARATI", label: "Gujarati" },
  { id: "ARABIC", label: "Arabic" },
  { id: "MANDARIN", label: "Mandarin" },
  { id: "CANTONESE", label: "Cantonese" },
  { id: "SPANISH", label: "Spanish" },
  { id: "TAGALOG", label: "Tagalog" },
  { id: "BENGALI", label: "Bengali" },
  { id: "TAMIL", label: "Tamil" },
  { id: "TELUGU", label: "Telugu" },
  { id: "MALAYALAM", label: "Malayalam" },
  { id: "MARATHI", label: "Marathi" },
  { id: "KANNADA", label: "Kannada" },
  { id: "NEPALI", label: "Nepali" },
  { id: "SINHALA", label: "Sinhala" },
  { id: "PASHTO", label: "Pashto" },
  { id: "DARI", label: "Dari" },
  { id: "FARSI_PERSIAN", label: "Farsi / Persian" },
  { id: "VIETNAMESE", label: "Vietnamese" },
  { id: "KOREAN", label: "Korean" },
  { id: "ITALIAN", label: "Italian" },
  { id: "PORTUGUESE", label: "Portuguese" },
  { id: "POLISH", label: "Polish" },
  { id: "RUSSIAN", label: "Russian" },
  { id: "UKRAINIAN", label: "Ukrainian" },
  { id: "OTHER", label: "Other" },
];

// Bobby's exact experience places (p.13) — includes "Still in school"
export const EXPERIENCE_PLACES = [
  { id: "COMMUNITY_RETAIL", label: "Community / Retail" },
  { id: "HOSPITAL", label: "Hospital" },
  { id: "LONG_TERM_CARE", label: "Long-Term Care" },
  { id: "CLINIC", label: "Clinic" },
  { id: "SPECIALTY", label: "Specialty pharmacy" },
  { id: "COMPOUNDING", label: "Compounding pharmacy" },
  { id: "MAIL_ORDER_CENTRAL", label: "Mail-order / central fill" },
  { id: "STILL_IN_SCHOOL", label: "Still in school / no experience yet" },
];

export const WORK_TYPES = [
  { id: "FULL_TIME", label: "Full-time" },
  { id: "PART_TIME", label: "Part-time" },
  { id: "RELIEF", label: "Relief / locum" },
  { id: "CASUAL", label: "Casual / on-call" },
  { id: "CONTRACT", label: "Contract" },
];

export const DAYS = [
  { id: "MON", label: "Mon" },
  { id: "TUE", label: "Tue" },
  { id: "WED", label: "Wed" },
  { id: "THU", label: "Thu" },
  { id: "FRI", label: "Fri" },
  { id: "SAT", label: "Sat" },
  { id: "SUN", label: "Sun" },
];

export const TIME_SLOTS = [
  { id: "MORNING", label: "Morning (6am–12pm)" },
  { id: "AFTERNOON", label: "Afternoon (12pm–5pm)" },
  { id: "EVENING", label: "Evening (5pm–10pm)" },
  { id: "OVERNIGHT", label: "Overnight (10pm–6am)" },
];

export const TRAVEL_DISTANCES = [
  { id: "5", label: "5 km" },
  { id: "10", label: "10 km" },
  { id: "25", label: "25 km" },
  { id: "50", label: "50 km" },
  { id: "100", label: "100 km" },
  { id: "200", label: "200+ km" },
];

// CCAPP-accredited PharmD / BScPhm programs (Canada-wide)
export const PHARMACY_SCHOOLS_PHARMD = [
  { id: "UOFT", label: "University of Toronto" },
  { id: "UWATERLOO", label: "University of Waterloo" },
  { id: "UALBERTA", label: "University of Alberta" },
  { id: "UBC", label: "University of British Columbia" },
  { id: "UMANITOBA", label: "University of Manitoba" },
  { id: "USASK", label: "University of Saskatchewan" },
  { id: "DALHOUSIE", label: "Dalhousie University" },
  { id: "LAVAL", label: "Université Laval" },
  { id: "UMONTREAL", label: "Université de Montréal" },
  { id: "MEMORIAL", label: "Memorial University" },
];

// CCAPP-accredited Pharmacy Technician programs (Canada-wide)
export const PHARMACY_SCHOOLS_TECH = [
  { id: "HUMBER", label: "Humber College" },
  { id: "CENTENNIAL", label: "Centennial College" },
  { id: "MOHAWK", label: "Mohawk College" },
  { id: "NIAGARA", label: "Niagara College" },
  { id: "SAULT", label: "Sault College" },
  { id: "ALGONQUIN", label: "Algonquin College" },
  { id: "FANSHAWE", label: "Fanshawe College" },
  { id: "STCLAIR", label: "St. Clair College" },
  { id: "NBCC", label: "New Brunswick Community College" },
  { id: "NSCC", label: "Nova Scotia Community College" },
  { id: "CNA", label: "College of the North Atlantic" },
  { id: "SAIT", label: "SAIT Polytechnic" },
  { id: "NAIT", label: "NAIT" },
  { id: "BOW_VALLEY", label: "Bow Valley College" },
  { id: "NORQUEST", label: "NorQuest College" },
  { id: "BCIT", label: "BCIT" },
  { id: "CDI", label: "CDI College" },
  { id: "STENBERG", label: "Stenberg College" },
  { id: "RRC", label: "Red River College Polytechnic" },
  { id: "SASK_POLY", label: "Saskatchewan Polytechnic" },
  { id: "CEGEP_GARNEAU", label: "Cégep Garneau" },
  { id: "CEGEP_LIMOILOU", label: "Cégep de Limoilou" },
];

// Combined — role determines which list to show
export const PHARMACY_SCHOOLS = [
  ...PHARMACY_SCHOOLS_PHARMD,
  ...PHARMACY_SCHOOLS_TECH,
  { id: "OTHER_SCHOOL", label: "Other / not listed" },
];

export const PHARMACY_PROGRAMS = [
  { id: "PHARMD", label: "PharmD" },
  { id: "BSCPHARM", label: "BScPharm" },
  { id: "PHARMD_BRIDGING", label: "PharmD (bridging)" },
  { id: "PHARM_TECH_DIPLOMA", label: "Pharmacy Technician Diploma" },
  { id: "OTHER_PROGRAM", label: "Other" },
];

export const GRADUATION_YEARS = Array.from({ length: 8 }, (_, i) => {
  const y = new Date().getFullYear() + i - 2;
  return { id: String(y), label: String(y) };
});

export const CANADIAN_CITIES = [
  "Toronto", "Montreal", "Vancouver", "Calgary", "Edmonton", "Ottawa",
  "Winnipeg", "Mississauga", "Brampton", "Hamilton", "Surrey", "Laval",
  "Halifax", "London", "Markham", "Vaughan", "Gatineau", "Saskatoon",
  "Kitchener", "Windsor", "Regina", "Richmond", "Burlington", "Oshawa",
  "Sherbrooke", "Barrie", "St. Catharines", "Cambridge", "Kelowna",
  "Kingston", "Guelph", "Thunder Bay", "Waterloo", "Lethbridge",
  "Nanaimo", "Fredericton", "Red Deer", "Kamloops", "Moncton",
  "Brantford", "Victoria", "Prince George", "Peterborough", "Sudbury",
  "St. John's", "Sarnia", "Abbotsford", "Sault Ste. Marie", "Belleville",
  "Chatham-Kent", "Drummondville", "Saint-Jérôme", "Granby", "Levis",
  "Charlottetown", "Whitehorse", "Yellowknife", "Iqaluit",
];

export const LICENSING_BODIES: Record<string, string> = {
  AB: "Alberta College of Pharmacy",
  BC: "College of Pharmacists of British Columbia",
  MB: "College of Pharmacists of Manitoba",
  NB: "New Brunswick College of Pharmacists",
  NL: "Newfoundland and Labrador Pharmacy Board",
  NS: "Nova Scotia College of Pharmacists",
  NT: "Government of the Northwest Territories",
  NU: "Government of Nunavut",
  ON: "Ontario College of Pharmacists",
  PE: "Prince Edward Island College of Pharmacists",
  QC: "Ordre des pharmaciens du Québec",
  SK: "Saskatchewan College of Pharmacy Professionals",
  YT: "Yukon Pharmacists",
};

// Bobby's exact 4 legal questions (p.9) — Q4 varies by role
export const LEGAL_QUESTIONS: Array<{
  key: string;
  version: string;
  text: string;
  roles?: string[];
}> = [
  {
    key: "eligible_to_work",
    version: "v1-dec2026",
    text: "Are you legally eligible to work in Canada?",
  },
  {
    key: "criminal_conviction",
    version: "v1-dec2026",
    text: "Have you ever been convicted of a criminal offence for which you have not received a pardon / record suspension?",
  },
  {
    key: "liability_insurance",
    version: "v1-dec2026",
    text: "Do you carry professional liability insurance that covers relief / locum work?",
  },
  {
    key: "licence_active",
    version: "v1-dec2026",
    text: "Is your licence / registration currently active and in good standing with your provincial college or licensing body?",
    roles: ["PHARMACIST", "PHARMACY_TECHNICIAN"],
  },
  {
    key: "student_enrolled",
    version: "v1-dec2026",
    text: "Are you currently enrolled in, or have you completed, a pharmacy program?",
    roles: ["PHARMACY_STUDENT"],
  },
  {
    key: "assistant_experience",
    version: "v1-dec2026",
    text: "Have you worked in a pharmacy before?",
    roles: ["PHARMACY_ASSISTANT"],
  },
];
