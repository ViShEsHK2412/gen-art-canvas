import { createContext, useContext } from 'react';

/**
 * Where menus, popovers and tooltips mount. Normally the document body; in Present mode the
 * fullscreen element provides itself here, so popups stay visible in fullscreen.
 */
export const PortalContainerContext = createContext<HTMLElement | null>(null);

export const usePortalContainer = () => useContext(PortalContainerContext) ?? undefined;
