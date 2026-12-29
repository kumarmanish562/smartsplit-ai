package com.smartsplit.controller;

import com.smartsplit.dto.GroupMemberDto;
import com.smartsplit.dto.ParseExpenseTextRequest;
import com.smartsplit.dto.ParseReceiptTextRequest;
import com.smartsplit.dto.ParsedExpenseDraftDto;
import com.smartsplit.repository.GroupMemberRepository;
import com.smartsplit.service.AiExpenseParserService;
import com.smartsplit.service.GroupAccessService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/groups/{groupId}/expenses/ai")
public class AiExpenseController {

    private final GroupAccessService groupAccessService;
    private final GroupMemberRepository groupMemberRepository;
    private final AiExpenseParserService aiExpenseParserService;

    public AiExpenseController(
            GroupAccessService groupAccessService,
            GroupMemberRepository groupMemberRepository,
            AiExpenseParserService aiExpenseParserService
    ) {
        this.groupAccessService = groupAccessService;
        this.groupMemberRepository = groupMemberRepository;
        this.aiExpenseParserService = aiExpenseParserService;
    }

    @PostMapping("/parse-text")
    public ResponseEntity<ParsedExpenseDraftDto> parseText(
            @PathVariable UUID groupId,
            @Valid @RequestBody ParseExpenseTextRequest request
    ) {
        groupAccessService.requireMembership(groupId);
        List<GroupMemberDto> members = groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)
                .stream()
                .map(GroupMemberDto::from)
                .toList();

        return ResponseEntity.ok(
                aiExpenseParserService.parseNaturalLanguageExpense(groupId, request.prompt(), members)
        );
    }

    @PostMapping("/parse-receipt")
    public ResponseEntity<ParsedExpenseDraftDto> parseReceipt(
            @PathVariable UUID groupId,
            @Valid @RequestBody ParseReceiptTextRequest request
    ) {
        groupAccessService.requireMembership(groupId);
        List<GroupMemberDto> members = groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)
                .stream()
                .map(GroupMemberDto::from)
                .toList();

        return ResponseEntity.ok(
                aiExpenseParserService.parseReceiptText(groupId, request.rawReceiptText(), members)
        );
    }
}
