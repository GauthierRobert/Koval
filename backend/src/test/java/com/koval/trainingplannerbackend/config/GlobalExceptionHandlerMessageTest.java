package com.koval.trainingplannerbackend.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerMessageTest {

    @Test
    void ownException_keepsMessage() {
        IllegalStateException ex = new IllegalStateException("This Google account is already linked");
        assertThat(GlobalExceptionHandler.clientSafeMessage(ex)).isEqualTo("This Google account is already linked");
    }

    @Test
    void libraryException_isGeneric() {
        IllegalStateException ex = new IllegalStateException("internal detail: connection pool state=CLOSED");
        ex.setStackTrace(new StackTraceElement[]{
                new StackTraceElement("com.mongodb.internal.Pool", "get", "Pool.java", 10)});
        assertThat(GlobalExceptionHandler.clientSafeMessage(ex)).isEqualTo("The request could not be processed.");
    }
}
