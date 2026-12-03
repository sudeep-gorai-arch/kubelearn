const backend = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '');
export default {webpack(config){config.resolve.extensionAlias={...config.resolve.extensionAlias,'.js':['.js','.ts','.tsx']};return config},transpilePackages:['@kube/shared'],async rewrites(){return backend?[{source:'/api/kubelearn/:path*',destination:`${backend}/:path*`}]:[]}};
