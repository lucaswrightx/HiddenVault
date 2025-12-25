import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'HiddenVault',
  projectId: 'b1466c5f51f64751a1e4a8b9a1f6c2d7',
  chains: [sepolia],
  ssr: false,
});
