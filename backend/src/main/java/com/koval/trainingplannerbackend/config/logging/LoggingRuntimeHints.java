package com.koval.trainingplannerbackend.config.logging;

import org.springframework.aot.hint.MemberCategory;
import org.springframework.aot.hint.RuntimeHints;
import org.springframework.aot.hint.RuntimeHintsRegistrar;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.ImportRuntimeHints;

/**
 * Native image: Spring Boot creates the structured log formatter named in
 * {@code logging.structured.format.console} by reflection, so its constructor must be reachable.
 */
@Configuration(proxyBeanMethods = false)
@ImportRuntimeHints(LoggingRuntimeHints.Registrar.class)
public class LoggingRuntimeHints {

    static class Registrar implements RuntimeHintsRegistrar {
        @Override
        public void registerHints(RuntimeHints hints, ClassLoader classLoader) {
            hints.reflection().registerType(GcpStructuredLogFormatter.class,
                    MemberCategory.INVOKE_PUBLIC_CONSTRUCTORS);
        }
    }
}
