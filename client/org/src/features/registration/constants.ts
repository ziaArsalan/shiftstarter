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

export const SKILLS = [
  { id: "CLINICAL_CONSULT", label: "Clinical consultations", group: "Clinical" },
  { id: "IMMUNIZATION", label: "Immunization / injection", group: "Clinical" },
  { id: "MINOR_AILMENTS", label: "Minor ailments prescribing", group: "Clinical" },
  { id: "MEDICATION_REVIEW", label: "Medication review (MedsCheck)", group: "Clinical" },
  { id: "SMOKING_CESSATION", label: "Smoking cessation", group: "Clinical" },
  { id: "DIABETES_MGMT", label: "Diabetes management", group: "Clinical" },
  { id: "COMPOUNDING", label: "Compounding", group: "Clinical" },
  { id: "STERILE_COMPOUNDING", label: "Sterile compounding", group: "Clinical" },
  { id: "ONCOLOGY", label: "Oncology", group: "Clinical" },
  { id: "LONG_TERM_CARE", label: "Long-term care", group: "Clinical" },
  { id: "HOSPITAL", label: "Hospital pharmacy", group: "Clinical" },
  { id: "DISPENSING", label: "Dispensing", group: "Dispensing" },
  { id: "INVENTORY", label: "Inventory management", group: "Dispensing" },
  { id: "BLISTER_PACK", label: "Blister packaging", group: "Dispensing" },
  { id: "NARCOTICS", label: "Narcotic / controlled substances", group: "Dispensing" },
  { id: "OTC_COUNSELLING", label: "OTC counselling", group: "Dispensing" },
  { id: "FRONT_STORE", label: "Front store / retail", group: "Dispensing" },
  { id: "CUSTOMER_SERVICE", label: "Customer service", group: "Dispensing" },
  { id: "BILLING_INSURANCE", label: "Third-party billing", group: "Dispensing" },
];

export const SOFTWARE = [
  { id: "KROLL", label: "Kroll" },
  { id: "FILLWARE", label: "Fillware" },
  { id: "HEALTHWATCH", label: "HealthWatch" },
  { id: "PHARMACLIK_RX", label: "PharmaClik Rx" },
  { id: "NEXXSYS", label: "Nexxsys" },
  { id: "PROPHARMA", label: "ProPharma" },
  { id: "QS1", label: "QS/1" },
  { id: "MCKESSON_PHARMACLICK", label: "McKesson PharmaClick" },
  { id: "TELUS_PHARMA_SPACE", label: "TELUS Pharma Space" },
  { id: "DISPILL", label: "Dispill" },
  { id: "RXLOCAL", label: "RxLocal" },
  { id: "BEST_RX", label: "BestRx" },
  { id: "PIONEER_RX", label: "PioneerRx" },
  { id: "LIBERTY_SOFTWARE", label: "Liberty Software" },
  { id: "COMPUTER_RX", label: "Computer-Rx" },
  { id: "SRS_PHARMACY", label: "SRS Pharmacy" },
  { id: "WINPHARM", label: "WinPharm" },
  { id: "MEDIWARE", label: "Mediware" },
  { id: "RXSOLUTIONS", label: "RxSolutions" },
  { id: "CERNER", label: "Cerner" },
  { id: "EPIC_WILLOW", label: "Epic Willow" },
  { id: "MEDITECH", label: "Meditech" },
  { id: "BAXTER_DOSEVIEW", label: "Baxter DoseView" },
  { id: "PHARMNET", label: "PharmNet" },
  { id: "RXMANAGER", label: "RxManager" },
  { id: "CENTRICITY", label: "GE Centricity" },
  { id: "DOCUMENT_MGMT", label: "Document management" },
  { id: "POS_SYSTEMS", label: "POS systems" },
  { id: "MS_OFFICE", label: "Microsoft Office" },
  { id: "GOOGLE_WORKSPACE", label: "Google Workspace" },
  { id: "EXCEL_SHEETS", label: "Excel / Sheets" },
  { id: "ZOOM_TEAMS", label: "Zoom / Teams" },
  { id: "EMR_GENERAL", label: "EMR (general)" },
  { id: "HEALTH_CONNECT", label: "Health Connect Ontario" },
  { id: "DRUG_INFO_DB", label: "Drug info databases" },
  { id: "OPATODAY", label: "OPAToday" },
  { id: "NAPRA_PORTAL", label: "NAPRA ePortal" },
  { id: "OTHER_SOFTWARE", label: "Other" },
];

export const LANGUAGES = [
  { id: "ENGLISH", label: "English" },
  { id: "FRENCH", label: "French" },
  { id: "MANDARIN", label: "Mandarin" },
  { id: "CANTONESE", label: "Cantonese" },
  { id: "PUNJABI", label: "Punjabi" },
  { id: "HINDI", label: "Hindi" },
  { id: "URDU", label: "Urdu" },
  { id: "TAGALOG", label: "Tagalog" },
  { id: "ARABIC", label: "Arabic" },
  { id: "SPANISH", label: "Spanish" },
  { id: "PORTUGUESE", label: "Portuguese" },
  { id: "ITALIAN", label: "Italian" },
  { id: "PERSIAN", label: "Persian / Farsi" },
  { id: "KOREAN", label: "Korean" },
  { id: "JAPANESE", label: "Japanese" },
  { id: "VIETNAMESE", label: "Vietnamese" },
  { id: "GERMAN", label: "German" },
  { id: "POLISH", label: "Polish" },
  { id: "RUSSIAN", label: "Russian" },
  { id: "TAMIL", label: "Tamil" },
  { id: "BENGALI", label: "Bengali" },
  { id: "GUJARATI", label: "Gujarati" },
  { id: "GREEK", label: "Greek" },
  { id: "UKRAINIAN", label: "Ukrainian" },
  { id: "SOMALI", label: "Somali" },
  { id: "AMHARIC", label: "Amharic" },
  { id: "SIGN_LANG", label: "Sign Language (ASL/LSQ)" },
  { id: "OTHER", label: "Other" },
];

export const EXPERIENCE_PLACES = [
  { id: "RETAIL", label: "Retail pharmacy" },
  { id: "HOSPITAL", label: "Hospital" },
  { id: "LTC", label: "Long-term care" },
  { id: "COMMUNITY", label: "Community health" },
  { id: "COMPOUNDING", label: "Compounding pharmacy" },
  { id: "SPECIALTY", label: "Specialty pharmacy" },
  { id: "MAIL_ORDER", label: "Mail-order / central fill" },
  { id: "GOVERNMENT", label: "Government / public health" },
  { id: "ACADEMIA", label: "Teaching / academia" },
  { id: "INDUSTRY", label: "Pharmaceutical industry" },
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

export const PHARMACY_SCHOOLS = [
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
  { id: "OTHER_SCHOOL", label: "Other" },
];

export const PHARMACY_PROGRAMS = [
  { id: "PHARMD", label: "PharmD" },
  { id: "BSCPHARM", label: "BScPharm" },
  { id: "PHARMD_BRIDGING", label: "PharmD (bridging)" },
  { id: "PHARM_TECH_DIPLOMA", label: "Pharmacy Technician Diploma" },
  { id: "PHARM_ASSISTANT_CERT", label: "Pharmacy Assistant Certificate" },
  { id: "OTHER_PROGRAM", label: "Other" },
];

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

export const LEGAL_QUESTIONS = [
  {
    key: "eligible_to_work",
    version: "v1-dec2026",
    text: "I am legally eligible to work in Canada.",
  },
  {
    key: "criminal_conviction",
    version: "v1-dec2026",
    text: "I have not been convicted of a criminal offence related to the practice of pharmacy.",
  },
  {
    key: "licence_good_standing",
    version: "v1-dec2026",
    text: "My professional licence (if applicable) is in good standing with no pending disciplinary actions.",
    licensedOnly: true,
  },
  {
    key: "truthful_info",
    version: "v1-dec2026",
    text: "All information I have provided is truthful and accurate to the best of my knowledge.",
  },
];
