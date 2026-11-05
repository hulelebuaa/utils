"""Verify embedded icon resources without Windows (requires pefile)."""
import struct
import sys
from pathlib import Path
import pefile
for arg in sys.argv[1:]:
    path=Path(arg)
    pe=pefile.PE(str(path))
    resources={entry.id:entry.directory.entries for entry in pe.DIRECTORY_ENTRY_RESOURCE.entries}
    assert 3 in resources and 14 in resources, 'Missing RT_ICON / RT_GROUP_ICON'
    icons={entry.id:entry.directory.entries[0].data.struct for entry in resources[3]}
    group=resources[14][0].directory.entries[0].data.struct
    data=pe.get_data(group.OffsetToData,group.Size)
    reserved,kind,count=struct.unpack_from('<HHH',data)
    assert (reserved,kind,count)==(0,1,7)
    sizes=[]
    for index in range(count):
        w,h,colors,reserved,planes,bits,length,icon_id=struct.unpack_from('<BBBBHHIH',data,6+index*14)
        w,h=w or 256,h or 256
        assert w==h and bits==32 and planes==1
        resource=icons[icon_id]
        assert resource.Size==length
        bitmap=pe.get_data(resource.OffsetToData,resource.Size)
        header,width,height=struct.unpack_from('<Iii',bitmap)
        assert header==40 and width==w and height==2*h
        sizes.append(w)
    assert sorted(sizes)==[16,24,32,48,64,128,256]
    assert (pe.OPTIONAL_HEADER.MajorSubsystemVersion,pe.OPTIONAL_HEADER.MinorSubsystemVersion)<=(6,1)
    print(path.name+': verified 7 BMP icon resources and Windows 7 subsystem compatibility')
