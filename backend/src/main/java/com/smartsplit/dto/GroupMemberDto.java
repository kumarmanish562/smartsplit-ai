package com.smartsplit.dto;

import com.smartsplit.entity.GroupMember;
import java.util.UUID;

public record GroupMemberDto(
        UUID id,
        String name,
        String email,
        String upiId,
        String role
) {
    public static GroupMemberDto from(GroupMember member) {
        return new GroupMemberDto(
                member.getUser().getId(),
                member.getUser().getName(),
                member.getUser().getEmail(),
                member.getUser().getUpiId(),
                member.getRole()
        );
    }
}
