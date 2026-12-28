package com.smartsplit.dto;

import java.util.List;

public record GroupBalancesResponse(
        List<BalanceDto> balances,
        List<SettlementSuggestionDto> suggestedSettlements
) {
}
