/** Printing the labels through the iPad's print window (AirPrint); nothing is kept. */
import * as Print from 'expo-print';

import { LABEL_PAPERS, type LabelPaper } from './model';

/** Opens the print window. False when it was closed without printing. */
export async function printLabels(html: string, paper: LabelPaper): Promise<boolean> {
  const { width, height } = LABEL_PAPERS[paper];
  const { uri } = await Print.printToFileAsync({
    html,
    width,
    height,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  try {
    await Print.printAsync({ uri });
    return true;
  } catch {
    // Closing the print window is not an error.
    return false;
  }
}
