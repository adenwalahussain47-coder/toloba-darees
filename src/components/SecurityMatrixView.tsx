import { TOLOBA_SECURITY_TEST_MATRIX } from '../../firestore.rules.test';

export function SecurityMatrixView() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold text-[#064e3b]">Security Rules &amp; Invariant Matrix</h2>
        <p className="text-sm text-[#4b635b] mt-0.5">
          All 12 adversarial cases enforced by deployed <span className="font-mono text-xs">firestore.rules</span> and atomic transactions.
          Review and harden rules further before broad community rollout.
        </p>
      </div>

      <div className="bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#e3eae6] bg-[#f8faf9] text-xs font-semibold text-[#4b635b]">
                <th className="py-3 px-4 w-12">#</th>
                <th className="py-3 px-4">Attack / Edge Case</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Path</th>
                <th className="py-3 px-4">Expected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0] text-sm">
              {TOLOBA_SECURITY_TEST_MATRIX.map((tc) => (
                <tr key={tc.id} className="hover:bg-[#f8faf9] transition-colors">
                  <td className="py-3 px-4 font-mono text-xs text-[#6c8279] tabular-nums">{tc.id}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#10241d]">{tc.title}</div>
                    <div className="text-xs text-[#4b635b] mt-0.5">{tc.invariant}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#4b635b] whitespace-nowrap">{tc.role.replace(/_/g, ' ')}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#4b635b] whitespace-nowrap">{tc.path}</td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#b91c1c] whitespace-nowrap">{tc.expected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
