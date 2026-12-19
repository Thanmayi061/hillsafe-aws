import { useState, useCallback } from 'react';

export function useGpsLocation() {
  const [coords, setCoords] = useState(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState('');

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocError('GPS not supported in this browser.');
      return;
    }
    setLocLoading(true);
    setLocError('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(3)),
          lng: Number(pos.coords.longitude.toFixed(3)),
        });
        setLocLoading(false);
      },
      (err) => {
        setLocError(
          err.code === 1
            ? 'Location permission denied. Using preset hill routes.'
            : 'Unable to lock GPS signal. Try again.'
        );
        setLocLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  return { coords, locLoading, locError, requestLocation };
}
