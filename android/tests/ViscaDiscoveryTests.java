package com.ptzvision.android;
import java.util.*;
public final class ViscaDiscoveryTests {
    public static void main(String[] args)throws Exception{
        byte[] raw={(byte)0x90,0x50,1,2,3,4,5,6,7,8,(byte)255};
        if(!ViscaDiscovery.position(raw,0,raw.length))throw new AssertionError("raw position");
        byte[] wrapped=new byte[19];wrapped[0]=1;wrapped[1]=0x11;wrapped[3]=11;System.arraycopy(raw,0,wrapped,8,11);
        if(!ViscaDiscovery.position(wrapped,0,19))throw new AssertionError("Sony position");
        raw[4]=16;if(ViscaDiscovery.position(raw,0,11))throw new AssertionError("invalid nibble");
        if(ViscaDiscovery.position(new byte[]{(byte)0x90,0x41,(byte)255},0,3))throw new AssertionError("unrelated ACK");
        if(ViscaDiscovery.position(wrapped,0,18))throw new AssertionError("truncated header");
        if(args.length>0){
            List<ViscaDiscovery.Camera> cameras=ViscaDiscovery.scan();boolean found=false;
            for(ViscaDiscovery.Camera camera:cameras){System.out.println(camera.host+":"+camera.port+" "+camera.mode);if(camera.host.equals(args[0])&&camera.mode.equals("visca-udp"))found=true;}
            if(!found)throw new AssertionError("camera not found");
        }
        System.out.println("PASS VISCA discovery validation and network inquiry");
    }
}
