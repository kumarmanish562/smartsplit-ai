package com.smartsplit.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ParseReceiptTextRequest(
        @NotBlank(message = "Receipt text is required")
        @Size(max = 10000, message = "Receipt text must be at most 10000 characters")
        String rawReceiptText
) {
}
