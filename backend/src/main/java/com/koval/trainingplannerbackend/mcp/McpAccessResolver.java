package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.coach.AthleteAccessService.ResolvedSubject;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import org.springframework.stereotype.Service;

/**
 * Resolves the subject of a role-aware MCP read tool.
 *
 * <p>Many capabilities are useful both to an athlete acting on themselves and to a coach acting
 * on a managed athlete. Rather than expose two near-identical tools per capability, tools take a
 * single optional {@code athleteId} parameter and delegate the gate to this resolver: omit it to
 * act on yourself; pass a coached athlete's id to require the COACH role <em>and</em> a verified
 * coaching relationship. The rule itself lives in {@link AthleteAccessService} so REST controllers
 * share it without depending on the MCP layer.
 */
@Service
public class McpAccessResolver {

    private final AthleteAccessService athleteAccessService;

    public McpAccessResolver(AthleteAccessService athleteAccessService) {
        this.athleteAccessService = athleteAccessService;
    }

    /**
     * Resolve who a read targets, for the authenticated caller.
     *
     * @throws ForbiddenOperationException if the caller is not the coach of {@code athleteId}
     */
    public ResolvedSubject resolve(String athleteId) {
        return athleteAccessService.resolveSubject(SecurityUtils.getCurrentUserId(), athleteId);
    }
}
