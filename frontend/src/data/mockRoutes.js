export const INITIAL_ROUTES = {
  'skota-araku': {
    route_id: 'skota-araku',
    name: 'S.Kota → Ananthagiri → Araku Ghat',
    distance_km: 56,
    overall_risk_score: 48,
    advisor_message: 'Proceed with caution. Low visibility developing near Galikonda Peak Approach.',
    segments: [
      { segment_id: 'seg-1', name: 'S.Kota Foothills', elevation_m: 120, hairpins: 0, risk_score: 10, status: 'GREEN', weather: { temperature_2m: 22, relative_humidity_2m: 68, dew_point_2m: 16, visibility: 5000 }, active_reports: [] },
      { segment_id: 'seg-2', name: 'Ananthagiri Ghat Start', elevation_m: 680, hairpins: 6, risk_score: 25, status: 'GREEN', weather: { temperature_2m: 18, relative_humidity_2m: 82, dew_point_2m: 15, visibility: 1200 }, active_reports: [] },
      { segment_id: 'seg-3', name: 'Damuku Viewpoint', elevation_m: 950, hairpins: 4, risk_score: 45, status: 'AMBER', weather: { temperature_2m: 14, relative_humidity_2m: 94, dew_point_2m: 13.1, visibility: 220 }, active_reports: [{ report_id: 'rep_101', hazard_type: 'Dense Fog', visibility_meters: 80, upvotes: 1, expires_in_mins: 78 }] },
      { segment_id: 'seg-4', name: 'Borra Turn', elevation_m: 705, hairpins: 3, risk_score: 18, status: 'GREEN', weather: { temperature_2m: 16, relative_humidity_2m: 84, dew_point_2m: 13.3, visibility: 900 }, active_reports: [] },
      { segment_id: 'seg-5', name: 'Galikonda Peak Approach', elevation_m: 1340, hairpins: 5, risk_score: 48, status: 'AMBER', weather: { temperature_2m: 11, relative_humidity_2m: 96, dew_point_2m: 10.4, visibility: 120 }, active_reports: [] },
      { segment_id: 'seg-6', name: 'Araku Valley Entry', elevation_m: 910, hairpins: 0, risk_score: 20, status: 'GREEN', weather: { temperature_2m: 15, relative_humidity_2m: 80, dew_point_2m: 11.6, visibility: 1500 }, active_reports: [] },
    ],
  },
  'paderu-lambasingi': {
    route_id: 'paderu-lambasingi',
    name: 'Paderu → Lambasingi Corridor',
    distance_km: 32,
    overall_risk_score: 72,
    advisor_message: 'Hold departure until 8:30 AM. Confirmed dense mist at Lambasingi Mist Zone.',
    segments: [
      { segment_id: 'seg-1', name: 'Paderu Town Exit', elevation_m: 900, hairpins: 1, risk_score: 22, status: 'GREEN', weather: { temperature_2m: 13, relative_humidity_2m: 86, dew_point_2m: 10.8, visibility: 800 }, active_reports: [] },
      { segment_id: 'seg-2', name: 'Chintapalli Junction', elevation_m: 840, hairpins: 4, risk_score: 40, status: 'AMBER', weather: { temperature_2m: 10, relative_humidity_2m: 95, dew_point_2m: 9.2, visibility: 180 }, active_reports: [] },
      { segment_id: 'seg-3', name: 'Lambasingi Mist Zone', elevation_m: 1000, hairpins: 3, risk_score: 72, status: 'RED', weather: { temperature_2m: 6, relative_humidity_2m: 98, dew_point_2m: 5.7, visibility: 25 }, active_reports: [{ report_id: 'rep_201', hazard_type: 'Dense Fog', visibility_meters: 25, upvotes: 3, expires_in_mins: 64 }] },
    ],
  },
};
