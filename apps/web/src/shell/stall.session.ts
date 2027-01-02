import { createMarketState, interactWithStall, MARKET_STALLS } from '../ui/market.action.js';

export function createStallSession(balanceMinorUnits: number, currency: string, stalls:readonly (typeof MARKET_STALLS[number])[]=MARKET_STALLS) {
  let market = createMarketState(balanceMinorUnits, currency);
  let activeId = '';
  let feedback = '';
  let deltaIndex = 0;
  const activeStall = () => stalls.find(stall => stall.id === activeId);
  return {
    get market() { return market; },
    get feedback() { return feedback; },
    get deltaIndex() { return deltaIndex; },
    activeStall,
    setActiveStall(id: string) {
      if (id !== activeId) feedback = '';
      activeId = id;
    },
    trade(action: 'buy' | 'consume' | 'sell') {
      const result = interactWithStall(market, activeStall(), action);
      market = result.state;
      feedback = result.feedback;
      if (result.ok) deltaIndex++;
      return result.ok;
    },
  };
}
