export interface SafetyContact {
  id: string;
  label: string;
  subtitle: string;
  phone: string;
  email?: string;
  address?: string;
  verified: boolean;
}

export const SAFETY_CONTACTS: SafetyContact[] = [
  {
    id: "emergency",
    label: "Malaysia Emergency Services",
    subtitle: "Police / Ambulance / Fire",
    phone: "999",
    verified: true,
  },
  {
    id: "campus_security",
    label: "UTM Security (Bahagian Keselamatan)",
    subtitle: "Balai Keselamatan, UTM Johor Bahru",
    phone: "07-533 3013",
    email: "securityutm@utm.my",
    address:
      "Bahagian Keselamatan, Universiti Teknologi Malaysia, 81310 UTM Johor Bahru, Johor Darul Ta'zim",
    verified: true,
  },
];
