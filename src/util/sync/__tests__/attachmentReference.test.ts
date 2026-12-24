/** Tests of attachment references, with the vectors shared with gropius-sync and gropius-backend (section `addresses`) */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { attachmentIdOf, attachmentReference } from "../../attachments/attachmentReference";

const vectors = JSON.parse(readFileSync(join(process.env.SYNC_TEST_FIXTURES!, "attachment-vectors.json"), "utf8")) as {
    addresses: { address: string; id: string | null }[];
};

test("addresses are read as in the other repositories", () => {
    assert.ok(vectors.addresses.length > 0);
    for (const { address, id } of vectors.addresses) {
        assert.equal(attachmentIdOf(address), id, address);
        if (id != null) {
            assert.equal(attachmentReference(id), address);
        }
    }
});

test("only an id becomes a reference", () => {
    assert.throws(() => attachmentReference("../graphql"));
});
