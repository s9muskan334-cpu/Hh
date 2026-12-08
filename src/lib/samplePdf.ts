/**
 * Generates a real, standards-compliant 8-page study notes PDF (PDF 1.4)
 * completely client-side so users can test lazy scrolling, multi-page topic slicing,
 * and occlusion masking immediately without needing to hunt for a file.
 */

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

interface TextItem {
  x: number;
  y: number;
  size: number;
  text: string;
  bold?: boolean;
  color?: [number, number, number];
}

interface BoxItem {
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: [number, number, number];
  stroke?: [number, number, number];
  lineWidth?: number;
}

interface LineItem {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke?: [number, number, number];
  lineWidth?: number;
}

interface PageBlueprint {
  chapter: string;
  pageNumber: number;
  totalPages: number;
  boxes: BoxItem[];
  lines: LineItem[];
  texts: TextItem[];
}

function renderPageStream(bp: PageBlueprint): string {
  const ops: string[] = [];

  // Crisp page header bar
  ops.push('0.96 0.97 0.99 rg 40 742 532 30 re f');
  ops.push('0.82 0.85 0.91 RG 0.8 w 40 742 532 30 re S');

  // Header text
  ops.push(
    `BT /F2 10 Tf 0.12 0.16 0.28 rg 52 753 Td (${escapePdfText(bp.chapter)}) Tj ET`
  );
  ops.push(
    `BT /F1 9 Tf 0.35 0.41 0.53 rg 500 753 Td (Page ${bp.pageNumber} of ${bp.totalPages}) Tj ET`
  );

  // Draw boxes
  for (const box of bp.boxes) {
    if (box.fill) {
      ops.push(`${box.fill[0]} ${box.fill[1]} ${box.fill[2]} rg`);
    }
    if (box.stroke) {
      ops.push(`${box.stroke[0]} ${box.stroke[1]} ${box.stroke[2]} RG`);
      ops.push(`${box.lineWidth ?? 1} w`);
    }
    const op = box.fill && box.stroke ? 'B' : box.fill ? 'f' : 'S';
    ops.push(`${box.x} ${box.y} ${box.w} ${box.h} re ${op}`);
  }

  // Draw lines
  for (const l of bp.lines) {
    const c = l.stroke ?? [0.2, 0.25, 0.35];
    ops.push(`${c[0]} ${c[1]} ${c[2]} RG ${l.lineWidth ?? 1} w`);
    ops.push(`${l.x1} ${l.y1} m ${l.x2} ${l.y2} l S`);
  }

  // Draw text items
  for (const t of bp.texts) {
    const font = t.bold ? '/F2' : '/F1';
    const c = t.color ?? [0.1, 0.13, 0.2];
    ops.push(
      `BT ${font} ${t.size} Tf ${c[0]} ${c[1]} ${c[2]} rg ${t.x} ${t.y} Td (${escapePdfText(
        t.text
      )}) Tj ET`
    );
  }

  // Footer rule
  ops.push('0.85 0.88 0.92 RG 0.5 w 40 44 m 572 44 l S');
  ops.push(
    'BT /F1 8 Tf 0.45 0.42 0.58 rg 40 30 Td (Second Quest Illustrated Study Compendium - Ready for Multi-Page Slicing & Occlusion Masking) Tj ET'
  );

  return ops.join('\n');
}

function buildStudyPages(): PageBlueprint[] {
  const totalPages = 8;

  return [
    // PAGE 1: Cellular Respiration Part 1 (Spans to Page 2!)
    {
      chapter: 'Module 01 - Cellular Respiration & Bioenergetics',
      pageNumber: 1,
      totalPages,
      boxes: [
        { x: 40, y: 545, w: 532, h: 120, fill: [0.97, 0.98, 1.0], stroke: [0.76, 0.82, 0.93], lineWidth: 1 },
        { x: 56, y: 310, w: 145, h: 68, fill: [0.92, 0.98, 0.95], stroke: [0.08, 0.62, 0.45], lineWidth: 1.4 },
        { x: 234, y: 310, w: 145, h: 68, fill: [0.99, 0.96, 0.88], stroke: [0.85, 0.58, 0.08], lineWidth: 1.4 },
        { x: 412, y: 310, w: 145, h: 68, fill: [0.94, 0.95, 1.0], stroke: [0.28, 0.36, 0.78], lineWidth: 1.4 },
        { x: 40, y: 95, w: 532, h: 165, fill: [0.98, 0.98, 0.99], stroke: [0.82, 0.85, 0.9], lineWidth: 1 },
      ],
      lines: [
        { x1: 201, y1: 344, x2: 234, y2: 344, stroke: [0.15, 0.2, 0.32], lineWidth: 1.6 },
        { x1: 379, y1: 344, x2: 412, y2: 344, stroke: [0.15, 0.2, 0.32], lineWidth: 1.6 },
        { x1: 40, y1: 232, x2: 572, y2: 232, stroke: [0.82, 0.85, 0.9], lineWidth: 0.8 },
      ],
      texts: [
        { x: 40, y: 706, size: 20, bold: true, text: '1. Cellular Respiration & ATP Yield' },
        { x: 40, y: 684, size: 11, color: [0.32, 0.38, 0.5], text: 'Try slicing from this heading across the page break into Page 2 to test multi-page stitching!' },

        { x: 54, y: 642, size: 12, bold: true, text: 'Overall Stoichiometric Equation' },
        { x: 54, y: 616, size: 14, bold: true, color: [0.06, 0.45, 0.34], text: 'C6H12O6  +  6 O2   -->   6 CO2  +  6 H2O  +  30-32 ATP' },
        { x: 54, y: 588, size: 10.5, text: 'Glucose is progressively oxidized across three coupled metabolic stages.' },
        { x: 54, y: 568, size: 10.5, text: 'Key electron carriers: NADH (yields ~2.5 ATP) and FADH2 (yields ~1.5 ATP).' },

        { x: 40, y: 405, size: 13, bold: true, text: 'Metabolic Stage Flow Diagram (Mask the Stage Names & Locations)' },
        { x: 74, y: 355, size: 11, bold: true, color: [0.05, 0.45, 0.32], text: 'Stage 1: Glycolysis' },
        { x: 74, y: 336, size: 9.5, text: 'Location: Cytosol' },
        { x: 74, y: 320, size: 9.5, text: 'Net Yield: 2 ATP, 2 NADH' },

        { x: 248, y: 355, size: 11, bold: true, color: [0.68, 0.42, 0.04], text: 'Stage 2: Citric Acid' },
        { x: 248, y: 336, size: 9.5, text: 'Location: Mito. Matrix' },
        { x: 248, y: 320, size: 9.5, text: 'Net Yield: 2 GTP, 6 NADH' },

        { x: 425, y: 355, size: 11, bold: true, color: [0.2, 0.27, 0.65], text: 'Stage 3: Ox. Phos.' },
        { x: 425, y: 336, size: 9.5, text: 'Location: Inner Membrane' },
        { x: 425, y: 320, size: 9.5, text: 'Net Yield: ~26-28 ATP' },

        { x: 54, y: 242, size: 11.5, bold: true, text: 'Key Rate-Limiting Enzymes (High-Yield Exam Targets)' },
        { x: 54, y: 210, size: 10.5, bold: true, text: '1. Hexokinase / Glucokinase' },
        { x: 235, y: 210, size: 10.5, text: 'Phosphorylates glucose to Glucose-6-Phosphate (traps glucose).' },
        { x: 54, y: 184, size: 10.5, bold: true, text: '2. Phosphofructokinase-1 (PFK-1)' },
        { x: 235, y: 184, size: 10.5, text: 'Primary committed step; activated by AMP & Fructose-2,6-BP.' },
        { x: 54, y: 158, size: 10.5, bold: true, text: '3. Pyruvate Kinase' },
        { x: 235, y: 158, size: 10.5, text: 'Converts PEP to Pyruvate; inhibited by high ATP and Alanine.' },
        { x: 54, y: 122, size: 10, color: [0.42, 0.48, 0.58], text: '(Continued on Page 2: Electron Transport Chain Complexes I-IV & Chemiosmosis...)' },
      ],
    },

    // PAGE 2: Cellular Respiration Part 2 (Continuation!)
    {
      chapter: 'Module 01 - Cellular Respiration & Bioenergetics (Cont.)',
      pageNumber: 2,
      totalPages,
      boxes: [
        { x: 40, y: 470, w: 532, h: 200, fill: [0.98, 0.98, 1.0], stroke: [0.78, 0.82, 0.92], lineWidth: 1 },
        { x: 40, y: 220, w: 532, h: 205, fill: [0.99, 0.97, 0.94], stroke: [0.88, 0.76, 0.56], lineWidth: 1 },
      ],
      lines: [
        { x1: 40, y1: 635, x2: 572, y2: 635, stroke: [0.8, 0.84, 0.92], lineWidth: 0.9 },
        { x1: 40, y1: 595, x2: 572, y2: 595, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 555, x2: 572, y2: 555, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 515, x2: 572, y2: 515, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
      ],
      texts: [
        { x: 40, y: 702, size: 16, bold: true, text: '1.2 Electron Transport Chain & Chemiosmosis' },
        { x: 54, y: 647, size: 10.5, bold: true, text: 'Complex' },
        { x: 160, y: 647, size: 10.5, bold: true, text: 'Enzyme Name' },
        { x: 355, y: 647, size: 10.5, bold: true, text: 'Protons Pumped' },
        { x: 470, y: 647, size: 10.5, bold: true, text: 'Inhibitor' },

        { x: 54, y: 610, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Complex I' },
        { x: 160, y: 610, size: 10, text: 'NADH Dehydrogenase' },
        { x: 355, y: 610, size: 10, text: '4 H+ to IMS' },
        { x: 470, y: 610, size: 10, color: [0.75, 0.14, 0.25], text: 'Rotenone' },

        { x: 54, y: 570, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Complex II' },
        { x: 160, y: 570, size: 10, text: 'Succinate Dehydrogenase' },
        { x: 355, y: 570, size: 10, text: '0 H+ (FADH2 entry)' },
        { x: 470, y: 570, size: 10, color: [0.75, 0.14, 0.25], text: 'Malonate' },

        { x: 54, y: 530, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Complex III' },
        { x: 160, y: 530, size: 10, text: 'Cytochrome bc1 Complex' },
        { x: 355, y: 530, size: 10, text: '4 H+ (Q-cycle)' },
        { x: 470, y: 530, size: 10, color: [0.75, 0.14, 0.25], text: 'Antimycin A' },

        { x: 54, y: 490, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Complex IV' },
        { x: 160, y: 490, size: 10, text: 'Cytochrome c Oxidase' },
        { x: 355, y: 490, size: 10, text: '2 H+ (O2 -> H2O)' },
        { x: 470, y: 490, size: 10, color: [0.75, 0.14, 0.25], text: 'Cyanide / CO' },

        { x: 54, y: 398, size: 13, bold: true, color: [0.64, 0.36, 0.04], text: 'ATP Synthase (Complex V) - Rotary Catalysis' },
        { x: 54, y: 368, size: 10.5, text: '- F0 Subunit: Membrane-spanning proton channel driven by proton-motive force.' },
        { x: 54, y: 344, size: 10.5, text: '- F1 Subunit: Matrix catalytic head rotating through Open, Loose, and Tight states.' },
        { x: 54, y: 320, size: 10.5, text: '- Oligomycin: Blocks F0 proton channel, halting both ATP synthesis and O2 consumption.' },
        { x: 54, y: 296, size: 10.5, text: '- Uncouplers (Thermogenin / UCP1, 2,4-DNP): Dissipate H+ gradient as pure heat.' },
        { x: 54, y: 256, size: 10.5, bold: true, color: [0.05, 0.45, 0.32], text: 'Place your crimson Topic End line here to capture the entire Cellular Respiration module!' },
      ],
    },

    // PAGE 3: Cardiac Conduction System
    {
      chapter: 'Module 02 - Human Cardiac Electrophysiology',
      pageNumber: 3,
      totalPages,
      boxes: [
        { x: 40, y: 420, w: 250, h: 240, fill: [0.99, 0.95, 0.96], stroke: [0.85, 0.26, 0.38], lineWidth: 1.4 },
        { x: 312, y: 420, w: 260, h: 240, fill: [0.97, 0.98, 1.0], stroke: [0.78, 0.83, 0.92], lineWidth: 1 },
        { x: 64, y: 590, w: 120, h: 34, fill: [1, 1, 1], stroke: [0.82, 0.2, 0.32], lineWidth: 1.2 },
        { x: 112, y: 530, w: 120, h: 34, fill: [1, 1, 1], stroke: [0.82, 0.2, 0.32], lineWidth: 1.2 },
        { x: 96, y: 472, w: 130, h: 32, fill: [1, 1, 1], stroke: [0.82, 0.2, 0.32], lineWidth: 1.2 },
        { x: 64, y: 432, w: 185, h: 28, fill: [1, 1, 1], stroke: [0.82, 0.2, 0.32], lineWidth: 1.2 },
        { x: 40, y: 120, w: 532, h: 255, fill: [0.98, 0.99, 0.98], stroke: [0.74, 0.86, 0.8], lineWidth: 1 },
      ],
      lines: [
        { x1: 124, y1: 590, x2: 150, y2: 564, stroke: [0.82, 0.2, 0.32], lineWidth: 1.5 },
        { x1: 162, y1: 530, x2: 162, y2: 504, stroke: [0.82, 0.2, 0.32], lineWidth: 1.5 },
        { x1: 162, y1: 472, x2: 156, y2: 460, stroke: [0.82, 0.2, 0.32], lineWidth: 1.5 },
      ],
      texts: [
        { x: 40, y: 702, size: 20, bold: true, text: '2. Cardiac Conduction Pathway & ECG Waves' },
        { x: 40, y: 678, size: 11, color: [0.34, 0.4, 0.52], text: 'Ideal for testing Triangle & Rectangle mystery-tile masks on anatomical sequences.' },

        { x: 56, y: 638, size: 11, bold: true, color: [0.72, 0.14, 0.26], text: 'Impulse Propagation Sequence' },
        { x: 76, y: 603, size: 10.5, bold: true, text: '1. SA Node (60-100 bpm)' },
        { x: 124, y: 543, size: 10.5, bold: true, text: '2. AV Node (40-60 bpm)' },
        { x: 108, y: 484, size: 10.5, bold: true, text: '3. Bundle of His & Branches' },
        { x: 76, y: 442, size: 10.5, bold: true, text: '4. Purkinje Fibers (Fastest: 4 m/s)' },

        { x: 328, y: 634, size: 12, bold: true, text: 'ECG Waveform Correlation' },
        { x: 328, y: 602, size: 10.5, bold: true, color: [0.1, 0.45, 0.35], text: 'P Wave:' },
        { x: 386, y: 602, size: 10, text: 'Atrial depolarization (SA node)' },
        { x: 328, y: 572, size: 10.5, bold: true, color: [0.1, 0.45, 0.35], text: 'PR Interval:' },
        { x: 402, y: 572, size: 10, text: 'AV nodal delay (120-200 ms)' },
        { x: 328, y: 542, size: 10.5, bold: true, color: [0.1, 0.45, 0.35], text: 'QRS Complex:' },
        { x: 412, y: 542, size: 10, text: 'Ventricular depolarization (<120 ms)' },
        { x: 328, y: 512, size: 10.5, bold: true, color: [0.1, 0.45, 0.35], text: 'ST Segment:' },
        { x: 404, y: 512, size: 10, text: 'Isoelectric plateau (Phase 2 Ca2+)' },
        { x: 328, y: 482, size: 10.5, bold: true, color: [0.1, 0.45, 0.35], text: 'T Wave:' },
        { x: 386, y: 482, size: 10, text: 'Ventricular repolarization (K+ efflux)' },
        { x: 328, y: 446, size: 9.5, color: [0.4, 0.45, 0.55], text: 'Note: Atrial repolarization is hidden inside QRS.' },

        { x: 56, y: 348, size: 13, bold: true, text: 'Ventricular Myocyte Action Potential Phases (0 to 4)' },
        { x: 56, y: 316, size: 10.5, bold: true, text: 'Phase 0 (Upstroke):' },
        { x: 185, y: 316, size: 10.5, text: 'Rapid voltage-gated Na+ influx (INa).' },
        { x: 56, y: 288, size: 10.5, bold: true, text: 'Phase 1 (Early Repol.):' },
        { x: 185, y: 288, size: 10.5, text: 'Na+ channels inactivate; transient outward K+ current (Ito).' },
        { x: 56, y: 260, size: 10.5, bold: true, text: 'Phase 2 (Plateau):' },
        { x: 185, y: 260, size: 10.5, text: 'L-type Ca2+ influx balanced by delayed rectifier K+ efflux.' },
        { x: 56, y: 232, size: 10.5, bold: true, text: 'Phase 3 (Repolarization):' },
        { x: 185, y: 232, size: 10.5, text: 'Ca2+ channels close; massive K+ efflux restores negative Vm.' },
        { x: 56, y: 204, size: 10.5, bold: true, text: 'Phase 4 (Resting Vm):' },
        { x: 185, y: 204, size: 10.5, text: 'High K+ permeability via IK1 maintains resting potential near -90 mV.' },
        { x: 56, y: 152, size: 10, color: [0.35, 0.42, 0.5], text: 'Clinical Pearl: Class III antiarrhythmics (Amiodarone, Sotalol) block K+ channels to prolong Phase 3 & QT.' },
      ],
    },

    // PAGE 4: Autonomic Nervous System Receptors
    {
      chapter: 'Module 02 - Autonomic Pharmacology Summary',
      pageNumber: 4,
      totalPages,
      boxes: [
        { x: 40, y: 430, w: 532, h: 235, fill: [0.97, 0.98, 1.0], stroke: [0.76, 0.82, 0.92], lineWidth: 1 },
        { x: 40, y: 130, w: 532, h: 255, fill: [0.99, 0.98, 0.95], stroke: [0.88, 0.8, 0.65], lineWidth: 1 },
      ],
      lines: [
        { x1: 40, y1: 630, x2: 572, y2: 630, stroke: [0.76, 0.82, 0.92], lineWidth: 1 },
        { x1: 40, y1: 582, x2: 572, y2: 582, stroke: [0.86, 0.89, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 534, x2: 572, y2: 534, stroke: [0.86, 0.89, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 484, x2: 572, y2: 484, stroke: [0.86, 0.89, 0.95], lineWidth: 0.6 },
      ],
      texts: [
        { x: 40, y: 702, size: 18, bold: true, text: '2.2 G-Protein Coupled Receptors (Adrenergic & Muscarinic)' },
        { x: 54, y: 642, size: 10.5, bold: true, text: 'Receptor' },
        { x: 145, y: 642, size: 10.5, bold: true, text: 'G-Protein' },
        { x: 245, y: 642, size: 10.5, bold: true, text: 'Second Messenger' },
        { x: 400, y: 642, size: 10.5, bold: true, text: 'Primary Effect' },

        { x: 54, y: 600, size: 10.5, bold: true, text: 'Alpha-1' },
        { x: 145, y: 600, size: 10.5, color: [0.12, 0.45, 0.34], text: 'Gq' },
        { x: 245, y: 600, size: 10, text: 'IP3 / DAG -> Increase Ca2+' },
        { x: 400, y: 600, size: 10, text: 'Vasoconstriction, Mydriasis' },

        { x: 54, y: 552, size: 10.5, bold: true, text: 'Alpha-2' },
        { x: 145, y: 552, size: 10.5, color: [0.72, 0.16, 0.28], text: 'Gi' },
        { x: 245, y: 552, size: 10, text: 'Decrease cAMP' },
        { x: 400, y: 552, size: 10, text: 'Decrease NE release (presynaptic)' },

        { x: 54, y: 504, size: 10.5, bold: true, text: 'Beta-1' },
        { x: 145, y: 504, size: 10.5, color: [0.18, 0.3, 0.72], text: 'Gs' },
        { x: 245, y: 504, size: 10, text: 'Increase cAMP -> PKA' },
        { x: 400, y: 504, size: 10, text: 'Increase HR, Contractility, Renin' },

        { x: 54, y: 454, size: 10.5, bold: true, text: 'Beta-2' },
        { x: 145, y: 454, size: 10.5, color: [0.18, 0.3, 0.72], text: 'Gs' },
        { x: 245, y: 454, size: 10, text: 'Increase cAMP -> PKA' },
        { x: 400, y: 454, size: 10, text: 'Bronchodilation, Vasodilation' },

        { x: 54, y: 356, size: 13, bold: true, text: 'Muscarinic Cholinergic Subtypes (M1 - M3)' },
        { x: 54, y: 322, size: 10.5, bold: true, text: 'M1 (CNS & Enteric - Gq):' },
        { x: 220, y: 322, size: 10.5, text: 'Modulates cortical arousal and gastric acid secretion.' },
        { x: 54, y: 288, size: 10.5, bold: true, text: 'M2 (Heart SA/AV Node - Gi):' },
        { x: 220, y: 288, size: 10.5, text: 'Opens K+ channels, slows heart rate & AV conduction.' },
        { x: 54, y: 254, size: 10.5, bold: true, text: 'M3 (Smooth Muscle & Glands - Gq):' },
        { x: 220, y: 254, size: 10.5, text: 'Exocrine secretion, bronchoconstriction, pupillary miosis.' },
        { x: 54, y: 204, size: 10.5, bold: true, color: [0.64, 0.38, 0.04], text: 'Memory Anchor: "Q-I-S-S  Q-I-Q" = Alpha1(Gq), Alpha2(Gi), Beta1(Gs), Beta2(Gs) | M1(Gq), M2(Gi), M3(Gq)' },
      ],
    },

    // PAGE 5: Classical Mechanics & Thermodynamics
    {
      chapter: 'Module 03 - Physics: Mechanics & Thermodynamics',
      pageNumber: 5,
      totalPages,
      boxes: [
        { x: 40, y: 480, w: 252, h: 180, fill: [0.97, 0.98, 1.0], stroke: [0.76, 0.82, 0.92], lineWidth: 1 },
        { x: 320, y: 480, w: 252, h: 180, fill: [0.97, 0.99, 0.97], stroke: [0.72, 0.86, 0.78], lineWidth: 1 },
        { x: 40, y: 150, w: 532, h: 285, fill: [0.98, 0.98, 0.99], stroke: [0.8, 0.84, 0.9], lineWidth: 1 },
      ],
      lines: [
        { x1: 60, y1: 210, x2: 240, y2: 210, stroke: [0.16, 0.24, 0.45], lineWidth: 1.5 },
        { x1: 60, y1: 210, x2: 240, y2: 320, stroke: [0.16, 0.24, 0.45], lineWidth: 1.5 },
        { x1: 240, y1: 210, x2: 240, y2: 320, stroke: [0.16, 0.24, 0.45], lineWidth: 1.5 },
      ],
      texts: [
        { x: 40, y: 702, size: 20, bold: true, text: '3. Core Kinematics, Forces & Energy Laws' },

        { x: 56, y: 636, size: 12, bold: true, text: 'Uniform Acceleration Equations' },
        { x: 56, y: 604, size: 11.5, bold: true, color: [0.16, 0.28, 0.68], text: 'v = v0 + a*t' },
        { x: 56, y: 576, size: 11.5, bold: true, color: [0.16, 0.28, 0.68], text: 'dx = v0*t + (1/2) * a * t^2' },
        { x: 56, y: 548, size: 11.5, bold: true, color: [0.16, 0.28, 0.68], text: 'v^2 = v0^2 + 2 * a * dx' },
        { x: 56, y: 512, size: 9.5, text: 'Applies strictly when acceleration a is constant.' },

        { x: 336, y: 636, size: 12, bold: true, text: 'Work, Power & Momentum' },
        { x: 336, y: 604, size: 11.5, bold: true, color: [0.06, 0.48, 0.34], text: 'W = F * d * cos(theta)' },
        { x: 336, y: 576, size: 11.5, bold: true, color: [0.06, 0.48, 0.34], text: 'W_net = delta(KE) = 1/2 m(vf^2 - vi^2)' },
        { x: 336, y: 548, size: 11.5, bold: true, color: [0.06, 0.48, 0.34], text: 'J = F_avg * dt = delta(p) = m * dv' },
        { x: 336, y: 512, size: 9.5, text: 'Momentum conserved whenever net external F = 0.' },

        { x: 56, y: 404, size: 13, bold: true, text: 'Inclined Plane Force Decomposition (Great for Triangle Masking!)' },
        { x: 96, y: 222, size: 10.5, bold: true, text: 'theta' },
        { x: 140, y: 274, size: 10, bold: true, color: [0.75, 0.14, 0.24], text: 'm*g*sin(theta)' },
        { x: 248, y: 264, size: 10, bold: true, text: 'h = L*sin(theta)' },
        { x: 120, y: 192, size: 10, bold: true, text: 'base = L*cos(theta)' },

        { x: 310, y: 356, size: 11, bold: true, text: 'Force Components on Frictionless Ramp:' },
        { x: 310, y: 326, size: 10.5, text: '1. Parallel to incline: F_parallel = m * g * sin(theta)' },
        { x: 310, y: 298, size: 10.5, text: '2. Normal force: N = m * g * cos(theta)' },
        { x: 310, y: 270, size: 10.5, text: '3. Kinetic friction: f_k = mu_k * N = mu_k * m * g * cos(theta)' },
        { x: 310, y: 236, size: 10.5, bold: true, color: [0.06, 0.48, 0.34], text: 'Use [Draw Triangle] mode to occlude the right-triangle geometry!' },
      ],
    },

    // PAGE 6: Thermodynamics Laws
    {
      chapter: 'Module 03 - Thermodynamics & Statistical Mechanics',
      pageNumber: 6,
      totalPages,
      boxes: [
        { x: 40, y: 440, w: 532, h: 225, fill: [0.99, 0.97, 0.94], stroke: [0.88, 0.74, 0.5], lineWidth: 1 },
        { x: 40, y: 155, w: 532, h: 240, fill: [0.97, 0.98, 1.0], stroke: [0.76, 0.82, 0.92], lineWidth: 1 },
      ],
      lines: [
        { x1: 40, y1: 625, x2: 572, y2: 625, stroke: [0.88, 0.76, 0.56], lineWidth: 0.9 },
      ],
      texts: [
        { x: 40, y: 702, size: 18, bold: true, text: '3.2 Laws of Thermodynamics & State Functions' },
        { x: 56, y: 639, size: 12, bold: true, color: [0.65, 0.36, 0.04], text: 'The Four Fundamental Laws' },
        { x: 56, y: 598, size: 10.5, bold: true, text: 'Zeroth Law:' },
        { x: 160, y: 598, size: 10.5, text: 'Thermal equilibrium is transitive; defines temperature T.' },
        { x: 56, y: 564, size: 10.5, bold: true, text: 'First Law:' },
        { x: 160, y: 564, size: 10.5, text: 'delta(U) = Q - W (Conservation of total internal energy).' },
        { x: 56, y: 530, size: 10.5, bold: true, text: 'Second Law:' },
        { x: 160, y: 530, size: 10.5, text: 'delta(S_universe) >= 0; Carnot efficiency = 1 - (T_cold / T_hot).' },
        { x: 56, y: 496, size: 10.5, bold: true, text: 'Third Law:' },
        { x: 160, y: 496, size: 10.5, text: 'Entropy of a perfect crystal approaches 0 as T approaches 0 Kelvin.' },

        { x: 56, y: 365, size: 12.5, bold: true, text: 'Four Ideal Gas Processes (PV = nRT)' },
        { x: 56, y: 330, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Isothermal (dT = 0):' },
        { x: 215, y: 330, size: 10.5, text: 'delta(U) = 0, so Q = W = nRT * ln(V2 / V1).' },
        { x: 56, y: 296, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Isobaric (dP = 0):' },
        { x: 215, y: 296, size: 10.5, text: 'W = P * delta(V); heat transferred Q = n * Cp * delta(T).' },
        { x: 56, y: 262, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Isochoric (dV = 0):' },
        { x: 215, y: 262, size: 10.5, text: 'W = 0; all heat changes internal energy: delta(U) = Q = n*Cv*dT.' },
        { x: 56, y: 228, size: 10.5, bold: true, color: [0.16, 0.28, 0.68], text: 'Adiabatic (Q = 0):' },
        { x: 215, y: 228, size: 10.5, text: 'No heat exchange; delta(U) = -W and P * V^gamma = constant.' },
      ],
    },

    // PAGE 7: Organic Chemistry Reactions Part 1
    {
      chapter: 'Module 04 - Organic Chemistry Functional Groups',
      pageNumber: 7,
      totalPages,
      boxes: [
        { x: 40, y: 425, w: 532, h: 240, fill: [0.96, 0.99, 0.98], stroke: [0.68, 0.86, 0.79], lineWidth: 1 },
        { x: 40, y: 120, w: 532, h: 260, fill: [0.98, 0.98, 1.0], stroke: [0.78, 0.82, 0.92], lineWidth: 1 },
      ],
      lines: [
        { x1: 40, y1: 628, x2: 572, y2: 628, stroke: [0.68, 0.86, 0.79], lineWidth: 0.9 },
      ],
      texts: [
        { x: 40, y: 702, size: 19, bold: true, text: '4. Nucleophilic Substitution: SN1 vs SN2 Mastery' },
        { x: 56, y: 642, size: 11, bold: true, text: 'Feature' },
        { x: 205, y: 642, size: 11, bold: true, color: [0.06, 0.48, 0.34], text: 'SN2 (Concerted)' },
        { x: 405, y: 642, size: 11, bold: true, color: [0.22, 0.3, 0.72], text: 'SN1 (Two-Step)' },

        { x: 56, y: 602, size: 10.5, bold: true, text: 'Rate Law' },
        { x: 205, y: 602, size: 10.5, text: 'Rate = k [Substrate][Nu]' },
        { x: 405, y: 602, size: 10.5, text: 'Rate = k [Substrate]' },

        { x: 56, y: 568, size: 10.5, bold: true, text: 'Best Substrate' },
        { x: 205, y: 568, size: 10.5, text: 'Methyl > Primary > Secondary' },
        { x: 405, y: 568, size: 10.5, text: 'Tertiary > Secondary (Carbocation)' },

        { x: 56, y: 534, size: 10.5, bold: true, text: 'Stereochemistry' },
        { x: 205, y: 534, size: 10.5, text: '100% Walden Inversion' },
        { x: 405, y: 534, size: 10.5, text: 'Racemic Mixture (R + S)' },

        { x: 56, y: 500, size: 10.5, bold: true, text: 'Ideal Solvent' },
        { x: 205, y: 500, size: 10.5, text: 'Polar Aprotic (DMSO, DMF, Acetone)' },
        { x: 405, y: 500, size: 10.5, text: 'Polar Protic (H2O, EtOH, AcOH)' },

        { x: 56, y: 462, size: 10.5, bold: true, text: 'Rearrangements' },
        { x: 205, y: 462, size: 10.5, text: 'None (no carbocation)' },
        { x: 405, y: 462, size: 10.5, text: 'Common (1,2-Hydride / Methyl shifts)' },

        { x: 56, y: 348, size: 13, bold: true, text: 'Carbonyl Reactivity Hierarchy (Most to Least Reactive)' },
        { x: 56, y: 312, size: 11.5, bold: true, color: [0.75, 0.14, 0.26], text: 'Acyl Chloride  >  Anhydride  >  Aldehyde  >  Ketone  >  Ester  >  Amide' },
        { x: 56, y: 274, size: 10.5, text: '- Better leaving groups (Cl-, carboxylate) dramatically accelerate nucleophilic acyl substitution.' },
        { x: 56, y: 244, size: 10.5, text: '- Amides are least reactive due to strong nitrogen lone-pair resonance donation into C=O.' },
        { x: 56, y: 214, size: 10.5, text: '- LiAlH4 reduces ALL carbonyl derivatives (including esters & amides); NaBH4 reduces only aldehydes/ketones.' },
        { x: 56, y: 162, size: 10, color: [0.42, 0.48, 0.58], text: '(Continued on Page 8: Infrared Spectroscopy Characteristic Peaks)' },
      ],
    },

    // PAGE 8: IR Spectroscopy Cheat Sheet
    {
      chapter: 'Module 04 - Spectroscopy Quick Reference',
      pageNumber: 8,
      totalPages,
      boxes: [
        { x: 40, y: 360, w: 532, h: 300, fill: [0.98, 0.98, 1.0], stroke: [0.76, 0.82, 0.92], lineWidth: 1 },
        { x: 40, y: 140, w: 532, h: 175, fill: [0.94, 0.99, 0.96], stroke: [0.1, 0.65, 0.46], lineWidth: 1.2 },
      ],
      lines: [
        { x1: 40, y1: 622, x2: 572, y2: 622, stroke: [0.76, 0.82, 0.92], lineWidth: 0.9 },
        { x1: 40, y1: 570, x2: 572, y2: 570, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 518, x2: 572, y2: 518, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 466, x2: 572, y2: 466, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
        { x1: 40, y1: 414, x2: 572, y2: 414, stroke: [0.88, 0.9, 0.95], lineWidth: 0.6 },
      ],
      texts: [
        { x: 40, y: 702, size: 19, bold: true, text: '4.2 Infrared (IR) Spectroscopy Diagnostic Absorption Bands' },
        { x: 56, y: 636, size: 10.5, bold: true, text: 'Bond / Functional Group' },
        { x: 255, y: 636, size: 10.5, bold: true, text: 'Wavenumber (cm^-1)' },
        { x: 415, y: 636, size: 10.5, bold: true, text: 'Peak Shape & Intensity' },

        { x: 56, y: 590, size: 10.5, bold: true, text: 'Alcohol O-H' },
        { x: 255, y: 590, size: 10.5, color: [0.16, 0.28, 0.68], text: '3200 - 3600 cm^-1' },
        { x: 415, y: 590, size: 10.5, text: 'Strong, Broad (H-bonding)' },

        { x: 56, y: 538, size: 10.5, bold: true, text: 'Carboxylic Acid O-H' },
        { x: 255, y: 538, size: 10.5, color: [0.16, 0.28, 0.68], text: '2500 - 3300 cm^-1' },
        { x: 415, y: 538, size: 10.5, text: 'Very Broad (overlaps C-H)' },

        { x: 56, y: 486, size: 10.5, bold: true, text: 'Amine / Amide N-H' },
        { x: 255, y: 486, size: 10.5, color: [0.16, 0.28, 0.68], text: '3300 - 3500 cm^-1' },
        { x: 415, y: 486, size: 10.5, text: 'Medium, Sharp (1 or 2 spikes)' },

        { x: 56, y: 434, size: 10.5, bold: true, text: 'Nitrile C#N / Alkyne C#C' },
        { x: 255, y: 434, size: 10.5, color: [0.16, 0.28, 0.68], text: '2100 - 2260 cm^-1' },
        { x: 415, y: 434, size: 10.5, text: 'Medium, Sharp' },

        { x: 56, y: 382, size: 10.5, bold: true, text: 'Carbonyl C=O' },
        { x: 255, y: 382, size: 10.5, color: [0.75, 0.14, 0.26], text: '1680 - 1760 cm^-1' },
        { x: 415, y: 382, size: 10.5, text: 'Very Strong, Sharp Spike' },

        { x: 56, y: 282, size: 13, bold: true, color: [0.05, 0.46, 0.34], text: 'End of Compendium - Scroll Memory Test' },
        { x: 56, y: 248, size: 10.5, text: 'Return to the Quest Hub and reopen this PDF: Second Quest jumps straight back' },
        { x: 56, y: 226, size: 10.5, text: 'to your exact scroll position saved in IndexedDB!' },
        { x: 56, y: 186, size: 10.5, bold: true, text: 'Tip: Every saved PDF & Topic Slice starts with Delete-Lock enabled for safety.' },
      ],
    },
  ];
}

export function generateSampleStudyPdf(): { name: string; buffer: ArrayBuffer } {
  const pages = buildStudyPages();
  const encoder = new TextEncoder();

  // Object allocation:
  // 1: Catalog
  // 2: Pages
  // 3: Font /F1 (Helvetica)
  // 4: Font /F2 (Helvetica-Bold)
  // For each page i (0..N-1):
  //   pageObjNum = 5 + i * 2
  //   contentObjNum = 6 + i * 2
  const objects: string[] = [];

  const pageObjNums = pages.map((_, i) => 5 + i * 2);

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  pages.forEach((bp, i) => {
    const pageNum = 5 + i * 2;
    const contentNum = 6 + i * 2;
    const stream = renderPageStream(bp);
    const streamByteLen = encoder.encode(stream).length;

    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    cursor += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (const obj of objects) {
    offsets.push(cursor);
    pushStr(obj);
  }

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const finalBytes = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    finalBytes.set(c, pos);
    pos += c.length;
  }

  return {
    name: 'SecondQuest_Study_Compendium_8p.pdf',
    buffer: finalBytes.buffer,
  };
}
