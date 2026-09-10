package com.classet.auth.dto;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class AuthResponse {

    private final Long userId;
    private final String nickname;
    private final String accessToken;
}
