import React, { useState } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin } from '@vis.gl/react-google-maps';
import { MapPin, Compass, Navigation } from 'lucide-react';

interface BairroMapPickerProps {
  lat?: number;
  lng?: number;
  pontoReferencia?: string;
  onChangeLocation: (lat: number, lng: number) => void;
  municipio?: string;
}

const API_KEY = process.env.GOOGLE_MAPS_PLATFORM_KEY || '';
const hasValidKey = Boolean(API_KEY) && API_KEY !== 'YOUR_API_KEY';

export const BairroMapPicker: React.FC<BairroMapPickerProps> = ({
  lat = -19.9167,
  lng = -43.9345,
  pontoReferencia,
  onChangeLocation,
  municipio = 'Belo Horizonte',
}) => {
  const [currentLat, setCurrentLat] = useState<number>(lat);
  const [currentLng, setCurrentLng] = useState<number>(lng);

  const handleUpdate = (newLat: number, newLng: number) => {
    setCurrentLat(newLat);
    setCurrentLng(newLng);
    onChangeLocation(newLat, newLng);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
        <span className="flex items-center gap-1.5 text-sky-900">
          <MapPin className="w-4 h-4 text-sky-600" />
          Localização & Coordenadas Geográficas (Maps)
        </span>
        <button
          type="button"
          onClick={() => {
            // Default center for Belo Horizonte/MG region
            handleUpdate(-19.9167, -43.9345);
          }}
          className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 underline flex items-center gap-1"
        >
          <Compass className="w-3 h-3" />
          Redefinir no Centro
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Latitude (lat):
          </label>
          <input
            type="number"
            step="0.0001"
            value={currentLat}
            onChange={(e) => handleUpdate(Number(e.target.value), currentLng)}
            className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Longitude (lng):
          </label>
          <input
            type="number"
            step="0.0001"
            value={currentLng}
            onChange={(e) => handleUpdate(currentLat, Number(e.target.value))}
            className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
          />
        </div>
      </div>

      {/* Map display */}
      <div className="relative w-full h-44 rounded-xl overflow-hidden border border-slate-200 shadow-inner bg-slate-100 flex items-center justify-center">
        {hasValidKey ? (
          <APIProvider apiKey={API_KEY} version="weekly">
            <Map
              defaultCenter={{ lat: currentLat, lng: currentLng }}
              defaultZoom={13}
              mapId="BAIRRO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
              onClick={(e) => {
                if (e.detail.latLng) {
                  handleUpdate(e.detail.latLng.lat, e.detail.latLng.lng);
                }
              }}
            >
              <AdvancedMarker position={{ lat: currentLat, lng: currentLng }}>
                <Pin background="#0284c7" glyphColor="#ffffff" borderColor="#0369a1" />
              </AdvancedMarker>
            </Map>
          </APIProvider>
        ) : (
          <div className="w-full h-full bg-sky-900/10 flex flex-col items-center justify-center p-4 text-center space-y-2">
            <div className="p-3 bg-sky-600 text-white rounded-full shadow-md">
              <Navigation className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-sky-950">
                Ponto Marcado em {municipio}
              </p>
              <p className="text-[10px] text-slate-600 font-mono">
                Lat: {currentLat.toFixed(4)} | Lng: {currentLng.toFixed(4)}
              </p>
            </div>
            {pontoReferencia && (
              <span className="text-[10px] bg-white px-2.5 py-1 rounded-full text-slate-700 border border-slate-200 font-medium truncate max-w-[80%]">
                📍 {pontoReferencia}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
