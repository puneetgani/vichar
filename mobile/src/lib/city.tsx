import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

type CityChoice = { city: string | null; setCity: (city: string | null) => void };

const CityContext = createContext<CityChoice | null>(null);

export function CityProvider({ children }: { children: ReactNode }) {
  const [city, setCity] = useState<string | null>(null);
  const value = useMemo(() => ({ city, setCity }), [city]);
  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}

export function useCity() {
  const choice = useContext(CityContext);
  if (!choice) throw new Error('useCity must be used inside CityProvider');
  return choice;
}
