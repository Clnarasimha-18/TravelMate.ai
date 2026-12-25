import { jsPDF } from 'jspdf';
import type { SavedJourney } from '../../types/domain';
import { TRAVEL_MODE_LABELS, formatDistanceKm, formatDurationMillis } from './journeyLogic';

/** Exports a clean, multi-page downloadable PDF summary of a planned journey. */
export function exportJourneyToPdf(journey: SavedJourney): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;
  let y = 20;

  const ensureSpace = (needed: number) => {
    if (y + needed > 276) {
      doc.addPage();
      y = 20;
    }
  };

  // Header bar
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('TravelMate AI — Journey Itinerary', margin, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(journey.title, margin, 21);
  y = 38;

  // Overview section
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Journey Summary', margin, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const metaLines = [
    `Route: ${journey.startLocation.name}  ->  ${journey.endLocation.name}`,
    `Intermediate Stops: ${journey.intermediateStops.length}  |  Travel Mode: ${TRAVEL_MODE_LABELS[journey.travelMode]}`,
    `Start Date: ${journey.startDate || 'Flexible'}  |  Duration: ${journey.daysCount} day(s)  |  Travellers: ${journey.travellers}`,
    `Total Budget Target: INR ${journey.totalBudgetInr.toLocaleString('en-IN')}`,
    journey.totalDistanceKm != null
      ? `Total Distance: ${journey.totalDistanceKm.toFixed(1)} km (${journey.routeSource === 'google-routes' ? 'Google Maps routing' : 'Straight-line estimate'})`
      : 'Total Distance: Pending live route calculation',
    journey.totalDurationMinutes != null && journey.routeSource === 'google-routes'
      ? `Estimated Travel Time: ${formatDurationMillis(journey.totalDurationMinutes * 60000)} (Google Maps)`
      : 'Estimated Travel Time: Verify on live route map prior to travel',
  ];

  for (const line of metaLines) {
    const wrapped = doc.splitTextToSize(line, maxWidth) as string[];
    ensureSpace(wrapped.length * 5.2 + 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 5.2;
  }

  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  ensureSpace(12);
  doc.text('Stop Sequence', margin, y);
  y += 7;

  const allStops = [journey.startLocation, ...journey.intermediateStops, journey.endLocation];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  allStops.forEach((stop, idx) => {
    const role = idx === 0 ? 'Start' : idx === allStops.length - 1 ? 'Destination' : stop.isMandatory ? 'Mandatory Stop' : 'Stop';
    const text = `${idx + 1}. ${stop.name} (${stop.city}, ${stop.state}) — ${role}`;
    const wrapped = doc.splitTextToSize(text, maxWidth) as string[];
    ensureSpace(wrapped.length * 5 + 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 5;
  });

  if (journey.legs && journey.legs.length > 0) {
    y += 5;
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Segment Breakdown', margin, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    journey.legs.forEach((leg) => {
      const dur = leg.durationMillis > 0 ? ` · ${formatDurationMillis(leg.durationMillis)}` : '';
      const src = leg.source === 'google-routes' ? 'routed' : 'straight-line';
      const line = `${leg.fromLabel} -> ${leg.toLabel}: ${formatDistanceKm(leg.distanceMeters)}${dur} (${src})`;
      const wrapped = doc.splitTextToSize(line, maxWidth) as string[];
      ensureSpace(wrapped.length * 5 + 1);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 5;
    });
  }

  if (journey.dayPlan && journey.dayPlan.length > 0) {
    y += 5;
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Day-by-Day Plan', margin, y);
    y += 7;
    doc.setFontSize(9.5);
    journey.dayPlan.forEach((dp) => {
      ensureSpace(16);
      doc.setFont('helvetica', 'bold');
      doc.text(`Day ${dp.day}: ${dp.title}`, margin, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      const stopLine = doc.splitTextToSize(`Stops: ${dp.stops.join(' -> ')}`, maxWidth) as string[];
      doc.text(stopLine, margin, y);
      y += stopLine.length * 4.8;
      const noteLine = doc.splitTextToSize(dp.notes, maxWidth) as string[];
      doc.text(noteLine, margin, y);
      y += noteLine.length * 4.8 + 3;
    });
  }

  if (journey.aiExplanation) {
    y += 4;
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('AI Route Recommendations & Notes', margin, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const wrapped = doc.splitTextToSize(journey.aiExplanation, maxWidth) as string[];
    wrapped.forEach((line) => {
      ensureSpace(5);
      doc.text(line, margin, y);
      y += 4.8;
    });
  }

  // Honest footer disclaimer
  ensureSpace(16);
  y += 6;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  const disclaimer =
    'Disclaimer: Always confirm current temple/monument timings, entry permits, and road/rail/bus schedules on official government or tourism portals before travelling.';
  doc.text(doc.splitTextToSize(disclaimer, maxWidth) as string[], margin, y);

  const safeName = journey.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'travelmate-journey';
  doc.save(`${safeName}.pdf`);
}
