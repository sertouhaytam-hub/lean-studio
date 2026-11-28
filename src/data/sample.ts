import { Cell, Dataset, datasetFromRows } from "./dataset";

/**
 * Built-in sample worksheet: 36 months of inspection results plus store and
 * sales measurements. The defect rates and channel totals reproduce the
 * figures in the design (229 defectives in 3,584 units; Retail 120 of 1,773,
 * Online 109 of 1,811).
 */
const HEADERS = ["Month", "Defects", "Sample_Size", "Region", "Channel", "Store_A", "Store_B", "Store_C", "Sales", "Advertising", "Price"];

const ROWS: Cell[][] = [
  [1, 7, 101, "North", "Online", 55.0, 55.9, 61.3, 129.8, 35.0, 12.13],
  [2, 9, 109, "South", "Online", 50.9, 43.8, 63.3, 218.1, 45.9, 12.34],
  [3, 7, 100, "East", "Online", 50.8, 37.4, 58.2, 207.0, 41.0, 9.76],
  [4, 5, 97, "North", "Online", 56.2, 49.1, 67.4, 163.4, 19.0, 10.96],
  [5, 5, 96, "South", "Online", 55.1, 47.3, 66.2, 152.4, 22.0, 9.71],
  [6, 4, 98, "East", "Online", 45.8, 57.7, 81.7, 195.1, 44.9, 11.78],
  [7, 3, 109, "North", "Online", 51.6, 56.5, 66.5, 205.6, 38.9, 11.8],
  [8, 6, 97, "South", "Retail", 51.4, 45.5, 55.6, 194.4, 33.8, 9.89],
  [9, 11, 115, "East", "Online", 51.7, 57.5, 56.0, 176.6, 24.3, 10.93],
  [10, 4, 101, "North", "Retail", 56.0, 46.8, 53.6, 212.3, 37.4, 11.15],
  [11, 8, 84, "South", "Retail", 51.6, 52.1, 69.5, 143.2, 18.9, 10.3],
  [12, 10, 120, "East", "Online", 44.5, 50.9, 56.0, 201.8, 30.2, 12.12],
  [13, 6, 114, "North", "Retail", 54.0, 53.3, 60.4, 197.5, 30.9, 10.77],
  [14, 6, 92, "South", "Retail", 50.9, 57.3, 67.7, 259.3, 48.4, 10.14],
  [15, 5, 89, "East", "Retail", 51.2, 56.3, 54.6, 276.6, 45.7, 11.12],
  [16, 7, 113, "North", "Retail", 52.9, 54.6, 58.4, 212.0, 24.2, 11.69],
  [17, 3, 97, "South", "Online", 53.5, 56.4, 44.6, 201.1, 32.5, 10.1],
  [18, 4, 95, "East", "Online", 58.4, 55.4, 51.4, 229.2, 21.3, 10.44],
  [19, 7, 112, "North", "Retail", 55.7, 49.0, 55.9, 281.9, 46.9, 12.49],
  [20, 2, 106, "South", "Online", 52.9, 48.4, 64.7, 251.5, 45.5, 11.45],
  [21, 5, 96, "East", "Online", 48.5, 49.9, 71.6, 227.9, 25.4, 10.81],
  [22, 7, 87, "North", "Online", 47.0, 55.5, 60.8, 281.3, 37.4, 11.05],
  [23, 5, 90, "South", "Retail", 53.6, 51.1, 63.3, 265.7, 36.3, 9.86],
  [24, 5, 103, "East", "Retail", 59.1, 66.1, 62.5, 241.2, 20.3, 10.17],
  [25, 7, 92, "North", "Online", 52.5, 47.8, 70.7, 290.7, 41.7, 10.51],
  [26, 9, 102, "South", "Online", 51.7, 46.2, 69.0, 283.6, 33.9, 11.26],
  [27, 4, 94, "East", "Retail", 55.1, 57.1, 63.4, 320.9, 42.3, 10.19],
  [28, 10, 89, "North", "Retail", 44.7, 60.8, 52.0, 304.1, 33.6, 10.16],
  [29, 6, 94, "South", "Retail", 50.7, 55.5, 69.0, 222.0, 15.0, 9.71],
  [30, 7, 96, "East", "Retail", 54.8, 57.4, 64.4, 300.8, 26.3, 11.39],
  [31, 6, 100, "North", "Online", 56.8, 60.9, 71.9, 266.2, 15.7, 10.19],
  [32, 5, 99, "South", "Retail", 51.0, 52.1, 60.7, 381.5, 47.5, 12.22],
  [33, 12, 99, "East", "Retail", 54.3, 44.3, 78.4, 302.0, 45.8, 12.08],
  [34, 10, 93, "North", "Retail", 53.6, 49.5, 57.8, 372.2, 44.1, 9.71],
  [35, 5, 91, "South", "Online", 56.4, 58.1, 75.2, 307.2, 25.8, 10.21],
  [36, 7, 114, "East", "Retail", 46.5, 44.2, 62.0, 283.2, 17.0, 11.51],
];

/** The sample worksheet, with Defect_Rate (Defects ÷ Sample_Size) added as a 12th column. */
export function sampleDataset(): Dataset {
  const rows = ROWS.map((r) => [...r, Math.round(((r[1] as number) / (r[2] as number)) * 1e6) / 1e6]);
  return datasetFromRows("Sample data", [...HEADERS, "Defect_Rate"], rows);
}
