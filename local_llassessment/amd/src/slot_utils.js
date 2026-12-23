/**
 * Resolve Moodle quiz slot numbers from DOM (arena wraps, .que ids, field names).
 *
 * @module     local_llassessment/slot_utils
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    /**
     * @param {Element|null} que
     * @return {number}
     */
    const resolveSlotFromQue = function(que) {
        if (!que) {
            return 0;
        }

        const wrap = que.closest('.ll-arena-question-wrap') || que.closest('[data-slot]');
        if (wrap) {
            const wrapSlot = wrap.getAttribute('data-slot');
            if (wrapSlot && /^\d+$/.test(wrapSlot)) {
                return parseInt(wrapSlot, 10) || 0;
            }
        }

        const direct = que.getAttribute('data-slot');
        if (direct && /^\d+$/.test(direct)) {
            return parseInt(direct, 10) || 0;
        }

        const qid = que.id || '';
        const colonMatch = qid.match(/^q\d+:(\d+)$/);
        if (colonMatch) {
            return parseInt(colonMatch[1], 10) || 0;
        }
        const questionMatch = qid.match(/^question-\d+-(\d+)$/i);
        if (questionMatch) {
            return parseInt(questionMatch[1], 10) || 0;
        }

        const named = que.querySelector(
            'input[name*=":"], textarea[name*=":"], select[name*=":"]'
        );
        if (named && named.name) {
            const sm = named.name.match(/:(\d+)(?:_|$)/);
            if (sm) {
                return parseInt(sm[1], 10) || 0;
            }
        }

        return 0;
    };

    /**
     * @param {Element|null} que
     * @return {string}
     */
    const slotAttributeFromQue = function(que) {
        const slot = resolveSlotFromQue(que);
        return slot > 0 ? String(slot) : '';
    };

    /**
     * @param {Object|Array|null} slotMarks
     * @param {number} slotNo
     * @return {number|undefined}
     */
    const lookupSlotMark = function(slotMarks, slotNo) {
        if (!slotMarks || slotNo < 1) {
            return undefined;
        }
        if (slotMarks[String(slotNo)] != null) {
            return slotMarks[String(slotNo)];
        }
        if (slotMarks[slotNo] != null) {
            return slotMarks[slotNo];
        }
        return undefined;
    };

    return {
        resolveSlotFromQue: resolveSlotFromQue,
        slotAttributeFromQue: slotAttributeFromQue,
        lookupSlotMark: lookupSlotMark,
    };
});
