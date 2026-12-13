// Kwak, Lim & Chung (2021), KNHANES 2009–2012, Table 3.
// https://doi.org/10.3390/children8100894
// Coefficients are ordered by age 10–19: intercept, log(weight kg), log(height m).
const coefficients = {
  남: [
    [-2.4594, 0.6393, -0.8873], [-2.7872, 0.7239, -0.9037],
    [-2.6958, 0.7510, -1.3563], [-2.5866, 0.6986, -1.1493],
    [-2.9089, 0.7374, -0.8494], [-2.6254, 0.6494, -0.6994],
    [-2.9387, 0.7075, -0.5741], [-2.7174, 0.6883, -0.8325],
    [-2.4683, 0.6271, -0.8147], [-2.8122, 0.6978, -0.7272],
  ],
  여: [
    [-2.6518, 0.6893, -0.9149], [-2.5578, 0.6296, -0.6316],
    [-2.5512, 0.6316, -0.7089], [-2.7321, 0.6556, -0.5172],
    [-2.8048, 0.6781, -0.5720], [-3.1910, 0.7498, -0.3796],
    [-2.9609, 0.6909, -0.3457], [-2.9835, 0.7334, -0.6779],
    [-2.4692, 0.6221, -0.8295], [-2.4595, 0.5955, -0.5926],
  ],
};

type StudentMeasurements = {
  heightCm: number | null;
  weightKg: number | null;
  birthDate: Date;
  gender: string;
};

export function estimateWaistCm({ heightCm, weightKg, birthDate, gender }: StudentMeasurements, today = new Date()) {
  if (!heightCm || !weightKg || heightCm < 0 || weightKg < 0 || (gender !== "남" && gender !== "여")) return null;

  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(today);
  const [year, month, day] = date.split("-").map(Number);
  const yearOffset = Number(month * 100 + day < (birthDate.getUTCMonth() + 1) * 100 + birthDate.getUTCDate());
  const coefficientsForAge = coefficients[gender][year - birthDate.getUTCFullYear() - yearOffset - 10];
  if (!coefficientsForAge) return null;

  const [intercept, weightExponent, heightExponent] = coefficientsForAge;
  return 100 * Math.exp(intercept + weightExponent * Math.log(weightKg) + heightExponent * Math.log(heightCm / 100));
}
