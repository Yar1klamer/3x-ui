import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('coordinator', Path(__file__).with_name('wl-rescan.py'))
jobs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(jobs)

def sample(i, speed, title='test'):
    return {'uri': f'vless://sample@node{i}.example:443#{title}', 'speed_mbps': speed, 'ttfb_ms': 100}

class TestRescan(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        jobs.ROOT = jobs.WL = Path(directory.name)

    def test_limit_speed_and_duplicate(self):
        items = [sample(i, i) for i in range(1,13)]
        ranked = jobs.rank([items, [sample(5, 80, 'other')]])
        self.assertEqual(len(ranked), 10)
        self.assertEqual(ranked[0], sample(5, 80, 'other')['uri'])
        self.assertNotIn(sample(5, 5)['uri'], ranked)

    def test_stale_report_and_duplicate_start(self):
        jobs.handle('start', 'all')
        token = jobs.handle('poll','home')['id']
        self.assertEqual(jobs.handle('start','home')['source'],'all')
        jobs.handle('finish','home',{'id':'expired','rows':[sample(1,2)]})
        self.assertEqual(jobs.handle('poll','home')['id'],token)
        jobs.handle('finish','home',{'id':token,'rows':[]})
        self.assertEqual(jobs.handle('status','')['state'],'failed')

    def test_rollback_on_failed_probe(self):
        dest=jobs.WL/'wl_links.txt'
        dest.write_text('previous')
        jobs.handle('start','reserve')
        token=jobs.handle('poll','reserve')['id']
        jobs.handle('finish','reserve',{'id':token,'rows':[sample(1,2)]})
        with patch.object(jobs.subprocess,'run',side_effect=OSError()):
            self.assertEqual(jobs.handle('publish','')['state'],'failed')
        self.assertEqual(dest.read_text(),'previous')

if __name__ == '__main__':
    unittest.main()

