package ch.nokillswit

import ch.nokillswit.teamkpis.TeamKpiType
import ch.nokillswit.teamkpis.TeamKpiValueWrite
import ch.nokillswit.teamkpis.teamKpiValueProblem
import ch.nokillswit.teamkpis.validateTeamKpiDefinition
import ch.nokillswit.teamkpis.validateTeamKpiSummary
import ch.nokillswit.teamkpis.validateTeamKpiValue
import io.ktor.server.plugins.BadRequestException
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

/**
 * Pure combination matrix of the team-KPI validators — no PLAN flavor, so a target/current
 * value is always required (finite; 0–100 for PERCENTAGE). The route/service behavior on top is
 * covered by TeamKpiRoutesTest.
 */
class TeamKpiValidationTest {

    private fun definition(
        title: String = "Ship it",
        description: String = "",
        type: TeamKpiType = TeamKpiType.NUMBER,
        targetValue: Double? = 10.0,
    ) = validateTeamKpiDefinition(title, description, type, targetValue)

    // ---- definition: title/description bounds ----

    @Test
    fun `a valid NUMBER definition passes`() = definition()

    @Test
    fun `a blank title is rejected`() {
        assertFailsWith<BadRequestException> { definition(title = "   ") }
    }

    @Test
    fun `a title at the 200-char bound passes, one over is rejected`() {
        definition(title = "x".repeat(200))
        assertFailsWith<BadRequestException> { definition(title = "x".repeat(201)) }
    }

    @Test
    fun `a description at the 4000-char bound passes, one over is rejected`() {
        definition(description = "d".repeat(4000))
        assertFailsWith<BadRequestException> { definition(description = "d".repeat(4001)) }
    }

    // ---- definition: target rules ----

    @Test
    fun `a missing target is rejected for both types`() {
        assertFailsWith<BadRequestException> { definition(type = TeamKpiType.NUMBER, targetValue = null) }
        assertFailsWith<BadRequestException> { definition(type = TeamKpiType.PERCENTAGE, targetValue = null) }
    }

    @Test
    fun `a non-finite target is rejected`() {
        assertFailsWith<BadRequestException> { definition(targetValue = Double.NaN) }
        assertFailsWith<BadRequestException> { definition(targetValue = Double.POSITIVE_INFINITY) }
    }

    @Test
    fun `a PERCENTAGE target accepts the 0 and 100 bounds and rejects beyond them`() {
        definition(type = TeamKpiType.PERCENTAGE, targetValue = 0.0)
        definition(type = TeamKpiType.PERCENTAGE, targetValue = 100.0)
        assertFailsWith<BadRequestException> { definition(type = TeamKpiType.PERCENTAGE, targetValue = -0.1) }
        assertFailsWith<BadRequestException> { definition(type = TeamKpiType.PERCENTAGE, targetValue = 100.1) }
    }

    @Test
    fun `a NUMBER target has no range bound`() {
        definition(type = TeamKpiType.NUMBER, targetValue = -5000.0)
        definition(type = TeamKpiType.NUMBER, targetValue = 1e9)
    }

    // ---- data points ----

    private val today = LocalDate.of(2026, 8, 1)

    private fun dataPoint(
        type: TeamKpiType = TeamKpiType.NUMBER,
        value: Double? = 42.0,
        date: String? = "2026-08-01",
    ) = validateTeamKpiValue(type, TeamKpiValueWrite(date = date, value = value), today)

    @Test
    fun `a data point requires a finite value`() {
        dataPoint()
        assertFailsWith<BadRequestException> { dataPoint(value = null) }
        assertFailsWith<BadRequestException> { dataPoint(value = Double.NaN) }
    }

    @Test
    fun `a PERCENTAGE data-point value accepts the bounds and rejects beyond them`() {
        dataPoint(type = TeamKpiType.PERCENTAGE, value = 0.0)
        dataPoint(type = TeamKpiType.PERCENTAGE, value = 100.0)
        assertFailsWith<BadRequestException> { dataPoint(type = TeamKpiType.PERCENTAGE, value = -0.1) }
        assertFailsWith<BadRequestException> { dataPoint(type = TeamKpiType.PERCENTAGE, value = 100.1) }
    }

    @Test
    fun `a data point requires a date`() {
        assertFailsWith<BadRequestException> { dataPoint(date = null) }
    }

    @Test
    fun `a data-point date must be a strict zero-padded ISO date`() {
        assertFailsWith<BadRequestException> { dataPoint(date = "2026-8-1") }
        assertFailsWith<BadRequestException> { dataPoint(date = "01-08-2026") }
        assertFailsWith<BadRequestException> { dataPoint(date = "yesterday") }
    }

    @Test
    fun `a data-point date accepts today, the past, and one day of timezone tolerance`() {
        dataPoint(date = "2026-08-01")
        dataPoint(date = "2020-01-15")
        // v2.26.1: clients submit their BROWSER-local date while the server runs UTC — a
        // user ahead of UTC legitimately sends "tomorrow" between local and UTC midnight.
        dataPoint(date = "2026-08-02")
        assertFailsWith<BadRequestException> { dataPoint(date = "2026-08-03") }
    }

    // ---- summary ----

    @Test
    fun `the archive summary must be present, non-blank, and bounded`() {
        validateTeamKpiSummary("done")
        validateTeamKpiSummary("s".repeat(4000))
        assertFailsWith<BadRequestException> { validateTeamKpiSummary(null) }
        assertFailsWith<BadRequestException> { validateTeamKpiSummary("   ") }
        assertFailsWith<BadRequestException> { validateTeamKpiSummary("s".repeat(4001)) }
    }

    // ---- teamKpiValueProblem: the non-throwing core, with the batch endpoint's item codes ----

    private fun problem(type: TeamKpiType, date: String?, value: Double?) =
        teamKpiValueProblem(type, TeamKpiValueWrite(date = date, value = value), today)

    @Test
    fun `every data-point problem has its code and the single routes' message`() {
        val cases = listOf(
            Triple(problem(TeamKpiType.NUMBER, "2026-07-01", null), "VALUE_REQUIRED", "A team KPI data point requires 'value'"),
            Triple(problem(TeamKpiType.NUMBER, "2026-07-01", Double.NaN), "VALUE_NOT_FINITE", "Value must be a finite number"),
            Triple(
                problem(TeamKpiType.PERCENTAGE, "2026-07-01", 100.5),
                "PERCENTAGE_OUT_OF_RANGE", "A PERCENTAGE value must be between 0 and 100",
            ),
            Triple(problem(TeamKpiType.NUMBER, null, 1.0), "DATE_REQUIRED", "A team KPI data point requires 'date'"),
            Triple(
                problem(TeamKpiType.NUMBER, "2026-1-5", 1.0),
                "DATE_INVALID", "Data point date must be an ISO date (YYYY-MM-DD)",
            ),
            Triple(
                problem(TeamKpiType.NUMBER, "2026-08-03", 1.0),
                "DATE_IN_FUTURE", "Data point date must not be in the future",
            ),
        )
        cases.forEach { (found, code, message) ->
            assertEquals(code, found?.code)
            assertEquals(message, found?.message)
        }
    }

    @Test
    fun `a valid data point has no problem, tomorrow is tolerated and the value is checked before the date`() {
        assertNull(problem(TeamKpiType.PERCENTAGE, "2026-07-01", 100.0))
        assertNull(problem(TeamKpiType.NUMBER, "2026-08-02", -5.0))
        assertEquals("VALUE_REQUIRED", problem(TeamKpiType.NUMBER, null, null)?.code)
    }
}
