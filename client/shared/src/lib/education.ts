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

const labelOf = (list: ReadonlyArray<{ id: string; label: string }>, id: string | null) =>
  list.find((x) => x.id === id)?.label ?? id;

/** Saved ids as people read them ("UOFT" -> "University of Toronto"). */
export const schoolLabel = (id: string | null) => labelOf(PHARMACY_SCHOOLS, id);
export const programLabel = (id: string | null) => labelOf(PHARMACY_PROGRAMS, id);
